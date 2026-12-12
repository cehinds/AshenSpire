// src/engine/combat/combatTurn.js — the player's turn: start, end, reaction phase and flask.

import { effectLifecycleConfig } from '../../content/generated/effectLifecycleConfig.js';
import { QueueGearTurnGrants, GearFirstTurnSp } from '../gearHooks.js';
import { GrantRetreatCard, BandsPlayerTurnEnd } from '../bandRows.js';
import { PHYSICAL_CHANNEL, PrimaryChannelAttribute } from '../../model/attributeCatalog.js';
import { decayAtTurnStart } from '../statuses.js';
import { ElementTurnStart, ElementTurnEnd } from '../elementIdentity.js';
import { fixCoreEnabled } from '../../model/fixCoreMechanics.js';
import { proposalTurn, proposalRetained } from '../proposalStatusRuntime.js';
import { QueueItemTurnStart, ItemRetainIds } from '../itemPropertyHooks.js';
import { Withered } from '../cardBehavior.js';
import { hasCardChoice, returnHiddenCards } from '../cardZones.js';
import { configuredCombat, configuredModule } from '../gameProfileCombat.js';
import { decayStanceRoundStart } from '../combatMatchups.js';
import { resolveCombatCard } from '../combatExpansion.js';
import * as Control from '../combatStatusControl.js';
import * as Blight from '../ashenBlight.js';
import { ExpireCombatCounterAtTurnStart, startTacticalTurn } from '../combatMatchups.js';
import { NeutralExtraDraw } from '../stanceBenefits.js';
import { passiveMax } from '../../model/registries.js';
import { reconcileWardBlock } from '../../model/blockPresentation.js';
import * as A from '../actions.js';
import { CardChargeRules, StaminaCostOf } from '../../model/chargedCost.js';
import * as R from '../abilityRiders.js';
import {
    turnDrawCount,
    TurnDrawFloor,
    CapRetainedHand,
    endTurnCardFate,
    validateDiscardChoice,
    applyDiscardChoice,
    returnUnplayedCards,
} from '../handRules.js';
import { clearMeterGuards } from '../combatRatings.js';
import { ChangeAttribute, ClearTurnAttributeBoosts } from '../liveStats.js';
import * as Reactions from '../combatReactions.js';
import { clearEnemyReactionRolls } from '../enemyReactions.js';
import { fireOwnerHooks, findEntity } from '../triggers.js';
import { ResetPlayLog } from '../playChain.js';
import { ExpireTurnPowers, InstallPower, PowerExhausts } from '../powers.js';
import * as S from '../../framework/statusSemantics.js';
import { passiveMult } from '../../model/registries.js';
import { FluxAfterPlay, ClearFlux } from '../elementFlux.js';
import { chargeFlaskId } from '../../model/gracerefill.js';
import { propertyMountsOf } from '../properties.js';
import { DrainQueue as drainQueue } from './combatQueue.js';
import { RollIntents as rollIntents } from './combatIntents.js';
import { EnemyPhase as enemyPhase } from './combatEnemyTurn.js';


const ETHEREAL_KEYWORD = 'ethereal';

// A Retain property weighs a card by its Stamina and Mana price.
// Ethereal cards are never kept.
function retainWorth(combat, card)
{
    const def = resolveCombatCard(combat, card);
    if ((def.keywords || []).includes(ETHEREAL_KEYWORD))
    {
        return null;
    }
    const stamina = Number(StaminaCostOf(def, CardChargeRules(combat.registries))) || 0;
    return stamina + (Number(def.manaCost) || 0);
}

// ---------------------------------------------------------------------------
// Turn loop (SPEC §4.1 — order contractual)
// ---------------------------------------------------------------------------

function startPlayerTurn(combat)
{
    combat.turn += 1;
    returnHiddenCards(combat);
    if (!fixCoreEnabled(combat))
    {
        decayStanceRoundStart(combat);
    }
    clearEnemyReactionRolls(combat);
    // A `thisTurn` boost gained during the enemy phase (a Reaction) ends with that turn, so it is gone before the player acts.
    S.ClearTurnBoosts(combat, combat.player);
    combat.phase = 'player';
    const p = combat.player;
    ElementTurnStart(combat, p); // element identity (W25): Burn explosion, Chill, Freeze and Shock, read before the statuses decay
    decayAtTurnStart(combat, p);
    R.beginAbilityTurn(p);
    delete p.combatRetainedCards;
    delete p.combatRetainAllowances;
    p.counters.cardsPlayedThisTurn = 0;
    ResetPlayLog(combat, p);
    ExpireTurnPowers(combat, p);
    if (combat.gameProfile?.modules?.gear?.typeEffectsVersion === 1)
    {
        p.counters.spellsPlayedThisTurn = 0;
    }
    const eqcfg = combat.registries.balance.equipment || {};
    combat.swapsLeft = eqcfg.swapCostKind === 'allowance' ? eqcfg.swapAllowancePerTurn || 0 : 0;

    // (2) Lose all block — unless modified (generic 'retainBlock' modifier;
    // a 'blockCap' modifier clamps what is kept).
    if (!S.getFlag(combat, p, 'retainBlock'))
    {
        p.block = Math.min(
            p.block,
            Math.max(
                proposalRetained(combat, p),
                passiveMax(
                    combat.registries,
                    p.relicIds,
                    'retainBlockUpTo',
                    propertyMountsOf(combat, p),
                ),
            ),
        );
    }
    else
    {
        const cap = S.getCap(combat, p, 'blockCap');
        if (cap != null)
        {
            p.block = Math.min(p.block, cap);
        }
    }
    reconcileWardBlock(p);
    if (p.earthBlock)
    {
        p.earthBlock = Math.min(p.earthBlock, p.block);
    }
    // Poise and Ward guards (gainPoise / gainWard) expire with Block; no
    // retainBlock-style modifier keeps them.
    clearMeterGuards(p);
    ExpireCombatCounterAtTurnStart(combat, p);
    if (combat.combatExpansionVersion === 2)
    {
        const protection = startTacticalTurn(combat, p);
        if (protection.block)
        {
            A.gainBlock(combat, p, protection.block, {
                skipRatingBonus: true,
                logSource: 'defendStance',
            });
        }
        if (protection.barrier)
        {
            A.gainBarrier(combat, p, protection.barrier, {
                skipRatingBonus: true,
                logSource: 'defendStance',
            });
        }
        Blight.beginAshenBlightCycle(combat, p, String(p.combatOwnerCycle));
    }
    QueueItemTurnStart(combat, p); // W25 step 6: Block and a Poise guard from the player's item properties
    QueueGearTurnGrants(combat, p, 'start'); // owner, 2026-11-18: gear grants at the start of your turn

    // Set energy to base (relics that add energy hook playerTurnStart) — less
    // what a Stagger took (plan phase 8): the loss is owed to the next turn only.
    p.energy = Math.max(0, p.energyMax - (p.pendingActionLoss || 0));
    if (combat.turn === 1)
    {
        p.energy = Math.max(0, p.energy + GearFirstTurnSp(p)); // Encumbered: -1 SP on your first turn
    }
    if (configuredCombat(combat))
    {
        combat.gameProfileCommands = 0;
        const resources = configuredModule(combat, 'resources');
        if (!resources?.include?.includes('sp'))
        {
            p.energy = 0;
        }
        if (resources?.manaPerTurn)
        {
            p.mana = Math.min(p.maxMana, p.mana + resources.manaPerTurn);
        }
    }
    combat.equipmentPoolDeficits.stamina = p.energyMax - p.energy;
    p.pendingActionLoss = 0;

    // Draw.
    // Owner, 2026-11-14 (Wave 2.5): a player holding no stance draws one extra card (stanceBenefits.js). It sits above the hand cap for this turn;
    // turnDrawCount sets the cap again at the next turn start.
    const baseDraw = Math.max(
        TurnDrawFloor(combat),
        turnDrawCount(combat)
            - (combat.combatExpansionVersion === 2 && combat.turn === 1
                ? (Blight.ashenBlightBonuses(p).openingHandPenalty || 0)
                : 0),
    );
    const restDraw = NeutralExtraDraw(combat, p, combat.turn);
    if (restDraw > 0)
    {
        combat.handMax += restDraw;
    }
    GrantRetreatCard(combat); // rows (W25-BANDS): a retreat weapon puts a free Retreat card in hand first, so it holds a hand slot and the draw fills the rest
    A.drawCards(combat, baseDraw + restDraw);

    // playerTurnStart triggers + owner-relative status/stance hooks.
    combat.emit('playerTurnStart', { turn: combat.turn });
    const { targets: lifecycleTargets } = effectLifecycleConfig;
    for (const recurring of p.recurringBuffs || [])
    {
        for (const eff of recurring.effects || [])
        {
            const needsEnemy = eff.target
                && eff.target !== lifecycleTargets.self
                && eff.target !== lifecycleTargets.owner;
            const fallbackEnemy = (combat.enemies || []).find((enemy) => enemy.alive);
            const resolvedTarget = needsEnemy
                ? (fallbackEnemy || p)
                : p;
            combat.enqueue({
                effect: eff,
                source: p,
                owner: p,
                target: resolvedTarget,
                meta: { recurring: true, cardId: recurring.cardId },
            });
        }
    }
    proposalTurn(combat, p, 'start');
    fireOwnerHooks(combat, p, 'ownerTurnStart');
    drainQueue(combat);
    if (combat.combatExpansionVersion === 2 && !combat.result)
    {
        Control.recoverStatusesAtOwnerStart(combat, p, { cycle: p.combatOwnerCycle });
        Control.sleepRestoration(combat, p);
        p.energy = Math.max(0, p.energy - Control.consumeControlActionLoss(combat, p));
    }
}

function endPlayerTurn(combat, discardIds = [])
{
    const p = combat.player;
    const preserveLockedHand = Control.controlRestrictions(combat, p).locked;

    // (4) playerTurnEnd triggers first…
    combat.emit('playerTurnEnd', { turn: combat.turn });
    BandsPlayerTurnEnd(combat); // rows (W25-BANDS): one turn end of the Advance is spent
    proposalTurn(combat, p, 'end');
    fireOwnerHooks(combat, p, 'ownerTurnEnd');
    QueueGearTurnGrants(combat, p, 'end'); // owner, 2026-11-18: gear grants at the end of your turn
    drainQueue(combat);
    ElementTurnEnd(combat, p); // element identity (W25): Necrotic build-up
    if (combat.result)
    {
        return;
    }

    // …then each card still in hand fires its authored `onTurnEndInHand` effect
    // list (e.g. Guilt: lose 1 HP, SPEC §5.2). Content owns the numbers; the
    // engine only walks the hand, before the hand is discarded.
    let inHandFired = false;
    for (const card of [...combat.piles.hand])
    {
        const hook = resolveCombatCard(combat, card).onTurnEndInHand;
        if (!Array.isArray(hook) || !hook.length)
        {
            continue;
        }
        for (const eff of hook)
        {
            combat.enqueue({
                effect: eff,
                source: p,
                owner: p,
                target: p,
                meta: {
                    cardInstanceId: card.instanceId,
                    cardId: card.cardId,
                    trigger: 'turnEndInHand',
                },
            });
        }
        inHandFired = true;
    }
    if (inHandFired)
    {
        drainQueue(combat);
        if (combat.result)
        {
            return;
        }
    }

    S.ClearTurnBoosts(combat, p);
    ClearTurnAttributeBoosts(combat, p);
    ClearFlux(combat, p); // elemental flux ends with the player's turn (W25-F)
    // …then player status decay (perTurnEnd statuses −1 stack at owner's turn end)…
    S.decayAtTurnEnd(combat, p);

    // Stamina refills at turn start.
    p.counters.staminaSpentThisTurn = 0;

    // …then refresh ordinary cards, keeping Retain; Ethereal cards exhaust. The
    // fate of each card is the framework's call (src/framework/lifecycle.js);
    // this engine only moves the card and emits the receipt.
    // W25 step 6: a Retain property keeps its dearest cards (never Ethereal ones) through the discard.
    const kept = ItemRetainIds(combat, p, (card) => retainWorth(combat, card));
    if (kept.length)
    {
        p.combatRetainedCards = [...(p.combatRetainedCards || []), ...kept];
    }
    applyDiscardChoice(combat, discardIds);
    if (Reactions.usesReactions(combat))
    {
        combat.reactionHandCleanup = { preserveLockedHand };
        if (combat.combatExpansionVersion === 2)
        {
            Control.endControlTurn(combat, p, combat.controlRecoveryChoice);
        }
        return;
    }
    finishPlayerHand(combat, preserveLockedHand);
}

function finishPlayerHand(combat, preserveLockedHand = false)
{
    const p = combat.player;
    const keep = [];
    const toDiscard = [];
    const toExhaust = [];
    for (const card of combat.piles.hand)
    {
        if (preserveLockedHand && combat.combatExpansionVersion === 2)
        {
            keep.push(card);
            continue;
        }
        const fate = endTurnCardFate(combat, card);
        if (fate === 'keep')
        {
            keep.push(card);
        }
        else if (fate === 'exhaust')
        {
            toExhaust.push(card);
        }
        else
        {
            toDiscard.push(card);
        }
    }
    if (!preserveLockedHand)
    {
        CapRetainedHand(combat, keep, toDiscard);
    }
    if (combat.combatExpansionVersion === 2 && !combat.reactionHandCleanup)
    {
        Control.endControlTurn(combat, p, combat.controlRecoveryChoice);
    }
    combat.piles.hand = keep;
    for (const card of toExhaust)
    {
        combat.piles.exhaust.push(card);
        combat.emit('cardExhausted', {
            cardInstanceId: card.instanceId,
            cardId: card.cardId,
            reason: 'ethereal',
        });
    }
    returnUnplayedCards(combat, toDiscard);

    // Unspent energy is lost.
    p.energy = 0;
    drainQueue(combat);
}

function finishAbilityPlay(combat)
{
    const play = R.abilityResolved(combat);
    if (!play)
    {
        return;
    }
    const physicalAttribute = PrimaryChannelAttribute(PHYSICAL_CHANNEL, combat.registries);
    for (const amount of play.gearStrengthGrants || [])
    {
        ChangeAttribute(combat, combat.player, physicalAttribute, amount, { thisTurn: true });
    }
    const inst = play.instance;
    const def = resolveCombatCard(combat, inst);
    FluxAfterPlay(combat, combat.player, play.ref, def); // the cast's element becomes the flux once its own effects have resolved (W25-F)

    // Expanded Powers carry Exhaust; legacy Powers without it leave play.
    // The destination is the framework's call; this engine moves the card.
    if (!combat.result)
    {
        // Wither N (games/ashenspire/content/mechanics/useLimit.json): the copy's Nth play this fight exhausts it. Exhaust keeps precedence.
        const {
            keywords: lifecycleKeywords,
            destinations: lifecycleDestinations,
            cardTypes: lifecycleCardTypes,
        } = effectLifecycleConfig;
        const exhausts = def.keywords?.includes(lifecycleKeywords.exhaust)
            || play.exhaustSelf === true
            || PowerExhausts(combat, def);
        const withered = !exhausts && Withered(combat.player, inst, def, combat);
        const destination = PowerExhausts(combat, def)
            ? lifecycleDestinations.exhaust
            : configuredCombat(combat)
            ? (exhausts || withered
                ? lifecycleDestinations.exhaust
                : def.type === lifecycleCardTypes.power
                ? lifecycleDestinations.removed
                : lifecycleDestinations.discard)
            : (play.exhaustSelf === true
                ? lifecycleDestinations.exhaust
                : combat.registries.framework.afterPlayDestination(def, { withered }));
        if (destination === 'EXHAUST_PILE')
        {
            combat.piles.exhaust.push(inst);
            combat.emit('cardExhausted', {
                cardInstanceId: inst.instanceId,
                cardId: inst.cardId,
                reason: withered ? 'withered' : 'played',
            });
        }
        else if (destination === 'HAND')
        {
            combat.piles.hand.push(inst); // Recall After Use (no shipped card carries it yet)
        }
        else if (destination !== 'REMOVED_FROM_PLAY')
        {
            combat.piles.discard.push(inst);
        }
        InstallPower(combat, combat.player, def, inst);
        drainQueue(combat);
    }
}

function doEndTurn(combat, discardIds = [])
{
    if (combat.phase !== 'player')
    {
        throw new Error('Not the player turn');
    }
    validateDiscardChoice(combat, discardIds);
    endPlayerTurn(combat, discardIds);
    if (combat.result)
    {
        return;
    }
    enemyPhase(combat);
    if (Reactions.reactionPaused(combat))
    {
        return;
    }
    if (combat.result)
    {
        return;
    }
    finishReactionPhase(combat);
}

function resumeEnemyTurn(combat)
{
    if (hasCardChoice(combat) || combat.reactionResume)
    {
        return;
    }
    if (!combat.reactionCursor)
    {
        drainQueue(combat);
        finishAbilityPlay(combat);
        return;
    }
    enemyPhase(combat);
    if (combat.result || Reactions.reactionPaused(combat))
    {
        return;
    }
    finishReactionPhase(combat);
}

function finishReactionPhase(combat)
{
    if (combat.reactionHandCleanup)
    {
        finishPlayerHand(combat, combat.reactionHandCleanup.preserveLockedHand);
        delete combat.reactionHandCleanup;
        if (combat.result)
        {
            return;
        }
    }
    rollIntents(combat); // (6) new intents rolled, then back to (2)
    startPlayerTurn(combat);
}

function doUseFlask(combat, { slot, chargeKind, targetId })
{
    if (combat.phase !== 'player')
    {
        throw new Error('Flasks can only be used on the player turn');
    }
    const p = combat.player;
    const chargeId = chargeFlaskId(combat.registries, chargeKind);
    const currentKey = chargeKind && `${chargeKind}Current`;
    if (chargeId && (!p.flaskCharges || p.flaskCharges[currentKey] <= 0))
    {
        throw new Error(`No ${chargeKind} flask charges`);
    }
    const flask = chargeId ? { flaskId: chargeId } : p.flasks[slot];
    if (!flask)
    {
        throw new Error(`No flask in slot ${slot}`);
    }
    const def = combat.registries.flasks.get(flask.flaskId);
    let target = null;
    if (targetId != null)
    {
        target = findEntity(combat, targetId);
        if (!target || !target.alive)
        {
            throw new Error(`Invalid target '${targetId}'`);
        }
    }
    else if (def.targeted)
    {
        target = combat.enemies.find((e) => e.alive) || null;
    }
    if (chargeId)
    {
        p.flaskCharges[currentKey] -= 1;
    }
    else
    {
        p.flasks.splice(slot, 1);
    }
    combat.emit('flaskUsed', { flaskId: flask.flaskId, slot, targetId: target ? target.id : null });
    // Cracked Tear-style passives scale flask amounts (rounded up, SPEC §5.4).
    const amountMult = passiveMult(
        combat.registries,
        p.relicIds,
        'flaskPowerMult',
        propertyMountsOf(combat, p),
    );
    for (const eff of def.effects || [])
    {
        combat.enqueue({
            effect: eff,
            source: p,
            owner: p,
            target,
            meta: amountMult !== 1 ? { amountMult } : {},
        });
    }
    drainQueue(combat);
}

export const StartPlayerTurn = startPlayerTurn;
export const FinishAbilityPlay = finishAbilityPlay;
export const DoEndTurn = doEndTurn;
export const ResumeEnemyTurn = resumeEnemyTurn;
export const DoUseFlask = doUseFlask;
