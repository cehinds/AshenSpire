// src/engine/combat/combatEnemyTurn.js — the enemy phase: turn start, delayed moves, move payloads.

import { previewEnemyAction } from '../enemyActionPreview.js';
import { core2ActionPolicyEnabled } from '../../model/core2ActionPolicy.js';
import {
    BandsEnemyAdvance,
    BandsEnemyHeldBack,
    BandsEnemyPhaseStart,
    BandsFormationBlock,
} from '../bandRows.js';
import { quoteRangeActions } from '../combatEngagement.js';
import { EnemyDefinitionOf } from '../../model/enemyMoveSet.js';
import { decayAtTurnStart } from '../statuses.js';
import { ElementTurnStart, ElementTurnEnd } from '../elementIdentity.js';
import { fixCoreEnabled } from '../../model/fixCoreMechanics.js';
import { proposalTurn } from '../proposalStatusRuntime.js';
import {
    beginEnemyBurdens,
    endEnemyBurdens,
    allowBurdenMove,
} from '../enemyBurdens.js';
import * as Control from '../combatStatusControl.js';
import { enqueueExpandedAction } from '../combatExpansionActions.js';
import { enemyMoveCarrier, expandedEnemyMove } from '../combatCardTactics.js';
import { RecordPlay, ResetPlayLog } from '../playChain.js';
import { ExpireCombatCounterAtTurnStart, setCombatStance, startTacticalTurn } from '../combatMatchups.js';
import { sameStance } from '../../model/stanceRules.js';
import { cancelKnowledgeAction } from '../enemyKnowledge.js';
import { reconcileWardBlock } from '../../model/blockPresentation.js';
import * as A from '../actions.js';
import { clearMeterGuards } from '../combatRatings.js';
import { ClearTurnAttributeBoosts } from '../liveStats.js';
import * as Reactions from '../combatReactions.js';
import * as Rounds from '../combatRoundsAdapter.js';
import { EndBrokenWhenDue } from '../brokenRule.js';
import { fireOwnerHooks } from '../triggers.js';
import * as S from '../../framework/statusSemantics.js';
import {
    DrainQueue as drainQueue,
    ConsumeEnemyIntent as consumeEnemyIntent,
    EnemyMoveActions as enemyMoveActions,
} from './combatQueue.js';
import {
    PresentIntent as presentIntent,
    EnemyHalted as enemyHalted,
    PerceptionRead as perceptionRead,
} from './combatIntents.js';


// The enemy turn start (SPEC §4.1 step 5): the start event, then each living enemy loses its block.
function enemyTurnStart(combat)
{
    combat.emit('enemyTurnStart', { turn: combat.turn });
    BandsEnemyPhaseStart(combat); // rows (W25-BANDS): an empty front row lets the back row step forward
    // Enemies lose their block at the start of THEIR turn.
    for (const e of combat.enemies)
    {
        if (!e.alive)
        {
            continue;
        }
        if (!S.getFlag(combat, e, 'retainBlock'))
        {
            e.block = 0;
        }
        if (e.earthBlock)
        {
            e.earthBlock = Math.min(e.earthBlock, e.block);
        }
        reconcileWardBlock(e);
        clearMeterGuards(e);
        ExpireCombatCounterAtTurnStart(combat, e);
        if (combat.combatExpansionVersion === 2)
        {
            const protection = startTacticalTurn(combat, e);
            if (protection.block)
            {
                A.gainBlock(combat, e, protection.block, {
                    skipRatingBonus: true,
                    logSource: 'defendStance',
                });
            }
            if (protection.barrier)
            {
                A.gainBarrier(combat, e, protection.barrier, {
                    skipRatingBonus: true,
                    logSource: 'defendStance',
                });
            }
        }
        const formation = BandsFormationBlock(combat, e); // rows (W25-BANDS rule 8): two or more in a row hold the line
        if (formation > 0)
        { // flat +data Block: gainBlock would add the enemy's Defense rating, so the same blockCap clamp gainBlock applies is taken here
            const cap = S.getCap(combat, e, 'blockCap'),
                gain = cap != null
                    ? Math.max(0, Math.min(formation, cap - (e.block || 0)))
                    : formation;
            if (gain > 0)
            {
                e.block = (e.block || 0) + gain;
                combat.emit('blockGained', {
                    targetId: e.id,
                    amount: gain,
                    total: e.block,
                    source: 'formation',
                });
            }
        }
    }
    drainQueue(combat);
}

// An enemy's move joins its play log once its effects have finished, so a chain reads only the
// moves before it. Its tags wait on the reaction cursor (plain data) while a player reaction pauses it.
function holdEnemyPlay(combat, cursor, enemy, move, moveId)
{
    const carrier = enemyMoveCarrier(enemy, move, moveId, combat);
    cursor.chainTags = [...(carrier.tags || [])];
}

function settleEnemyPlay(combat, cursor, enemy)
{
    if (!cursor.chainTags || Reactions.reactionPaused(combat))
    {
        return;
    }
    RecordPlay(combat, enemy, cursor.chainTags);
    delete cursor.chainTags;
}

// One enemy's own turn start: its owner-relative hooks (DoT ticks etc.) and, expanded, its status
// recovery. Leaves the enemy dead when a tick killed it.
function enemyOwnerTurnStart(combat, enemy)
{
    ElementTurnStart(combat, enemy); // element identity (W25)
    ResetPlayLog(combat, enemy);
    if (!enemy.alive)
    {
        return;
    }
    decayAtTurnStart(combat, enemy);
    if (fixCoreEnabled(combat))
    {
        // A Poise break (Staggered stance) took SP from this turn's pool; it is owed once.
        enemy.fixCoreStaminaRemaining = Math.max(
            0,
            (enemy.maxStamina ?? Rounds.enemyPool(EnemyDefinitionOf(combat.registries, enemy)))
                - (enemy.pendingStaminaLoss || 0),
        );
        if (core2ActionPolicyEnabled(combat))
        {
            enemy.stamina = enemy.fixCoreStaminaRemaining;
        }
        enemy.pendingStaminaLoss = 0;
    }
    beginEnemyBurdens(combat, enemy, Rounds.enemyPool(EnemyDefinitionOf(combat.registries, enemy)));
    Reactions.revealActor(combat, enemy);
    proposalTurn(combat, enemy, 'start');
    fireOwnerHooks(combat, enemy, 'ownerTurnStart');
    drainQueue(combat);
    if (combat.result || !enemy.alive)
    {
        return;
    }
    if (combat.combatExpansionVersion === 2)
    {
        Control.recoverStatusesAtOwnerStart(combat, enemy, { cycle: enemy.combatOwnerCycle });
        Control.sleepRestoration(combat, enemy);
    }
}

// Owner 2026-11-06: when an enemy loses SP during its own turn (a Poise break, a weakness, a reaction), the right-most
// planned move leaves the plan first, as visible feedback, until the rest fits the SP it has left. Nothing is
// re-picked and no RNG is drawn; each move is priced alone (enemyMoveQuote), as execution prices it.
function trimEnemyPlanDuringTurn(combat, enemy)
{
    if (
        !core2ActionPolicyEnabled(combat) || !enemy.alive || enemy.pendingMove
        || !enemy.plannedMoves?.length
    )
    {
        return;
    }
    const def = EnemyDefinitionOf(combat.registries, enemy);
    // Only a real SP loss trims: the SP the enemy was due to have after its last move (payment and Advance) must have dropped
    // (a Poise break, a weakness, a reaction). A shortfall without one (the range changed) stays what it was, a refusal
    // at act time, so the moves that play are exactly the ones that played before this trim existed.
    let paidLeft = null;
    for (let i = combat.eventLog.length - 1; i >= 0; i--)
    {
        const row = combat.eventLog[i];
        if (row.type === 'enemyTurnStart')
        {
            break;
        }
        if (row.type === 'enemyStaminaSpent' && row.sourceId === enemy.id)
        {
            paidLeft = row.expectedLeft ?? row.remaining;
            break;
        }
    }
    if (paidLeft == null || Rounds.enemyAvailableSp(enemy) >= paidLeft)
    {
        return;
    }
    // trimEnemyPlan prices the plan in order against a detached projected range state (a move that closes the distance
    // makes the next one cheaper) from a pool; the pool here is what the enemy has left now.
    const left = { ...enemy, maxStamina: Rounds.enemyAvailableSp(enemy), pendingStaminaLoss: 0 };
    const before = enemy.plannedMoves, ids = rows => rows.map(row => row.moveId).join(',');
    const kept = [...before], dropped = [];
    // Right-most first: shorten the plan until the whole remaining prefix is affordable as quoted in sequence.
    while (kept.length && ids(Rounds.trimEnemyPlan(left, def, kept, { combat })) !== ids(kept))
    {
        dropped.unshift(kept.pop().moveId);
    }
    if (!dropped.length)
    {
        return;
    }
    // The plan is the tail of movesHistory: drop the same moves there so maxConsecutive sees what will play.
    const history = enemy.movesHistory;
    const start = history?.length - before.length;
    if (history && start >= 0 && ids(before) === history.slice(start).join(','))
    {
        history.splice(start, before.length, ...kept.map(row => row.moveId));
    }
    enemy.plannedMoves = kept;
    combat.emit('enemyPlanTrimmed', {
        sourceId: enemy.id,
        dropped,
        remaining: kept.map(row => row.moveId),
    });
}

function enemyPhase(combat)
{
    if (!combat.reactionCursor)
    {
        combat.phase = 'enemy';
        delete combat.followTrace;
        enemyTurnStart(combat);
        if (combat.result)
        {
            return;
        }
    }
    const cursor = combat.reactionCursor || { index: 0, stage: 'start' };
    if (Reactions.usesReactions(combat))
    {
        combat.reactionCursor = cursor;
    }
    for (; cursor.index < combat.enemies.length; cursor.index++, cursor.stage = 'start')
    {
        const enemy = combat.enemies[cursor.index];
        if (combat.result)
        {
            return;
        }
        if (!enemy.alive)
        {
            continue;
        }
        if (cursor.stage === 'start')
        {
            // Owner-relative turn-start hooks (DoT ticks etc.).
            enemyOwnerTurnStart(combat, enemy);
            if (combat.result)
            {
                return;
            }
            if (!enemy.alive)
            {
                continue;
            }
            cursor.stage = 'payload';
        }
        let played = null;
        if (cursor.stage === 'payload')
        {
            cursor.stage = 'drain';
            if (
                enemy.skipNextTurn || S.getFlag(combat, enemy, 'skipTurn')
                || Control.controlRestrictions(combat, enemy).locked
                || Control.consumeControlActionLoss(combat, enemy)
            )
            {
                // Staggered / skip: the telegraphed move does not happen, and neither does the rest of its plan this turn.
                if (!enemy.pendingMove)
                {
                    cancelKnowledgeAction(combat, enemy);
                }
                enemy.skipNextTurn = false;
                enemy.planDue = false;
            }
            else if (enemy.pendingMove)
            {
                enemy.planDue = false;
                if (combat.turn >= enemy.pendingMove.resolveOnTurn)
                {
                    // Delayed move resolving: the committed attack lands regardless of
                    // newly rolled intents (SPEC §5.3 'Held Blade' pattern, generic data).
                    const def = EnemyDefinitionOf(combat.registries, enemy);
                    const moveId = enemy.pendingMove.moveId;
                    const move = def.moves[moveId];
                    const spPayment = enemy.pendingMove.spPayment;
                    enemy.pendingMove = null;
                    played = executeMovePayload(combat, enemy, move, moveId, { spPayment })
                        ? null
                        : { move, moveId };
                }
                // else: still charging (delay.turns > 1) — the enemy does nothing.
            }
            else if (enemy.intent && enemy.intent.moveId)
            {
                const def = EnemyDefinitionOf(combat.registries, enemy);
                const move = expandedEnemyMove(
                    enemy,
                    def.moves[enemy.intent.moveId],
                    enemy.intent.moveId,
                    combat,
                );
                if (move.delay)
                {
                    // A charging move takes the enemy's turn: its planned follow-ups do not play this turn.
                    enemy.planDue = false;
                    enemy.plannedMoves = [];
                    startDelayedMove(combat, enemy, move, enemy.intent.moveId);
                }
                else
                {
                    played = executeMovePayload(combat, enemy, move, enemy.intent.moveId)
                        ? null
                        : { move, moveId: enemy.intent.moveId };
                }
            }
        }
        drainQueue(combat);
        if (played)
        {
            holdEnemyPlay(combat, cursor, enemy, played.move, played.moveId);
        }
        settleEnemyPlay(combat, cursor, enemy);
        if (Reactions.reactionPaused(combat))
        {
            return;
        }
        if (combat.result)
        {
            return;
        }
        consumeEnemyIntent(combat, enemy);
        trimEnemyPlanDuringTurn(combat, enemy);

        // Normal combat (SPEC §4.6, owner 2026-10-12): the rest of the enemy's planned pool plays in order after its head.
        // Each move leaves the plan before it runs, so a reaction pause resumes at the next planned move.
        while (enemy.alive && enemy.planDue && !enemy.pendingMove && enemy.plannedMoves?.length)
        {
            // A stagger or Control lock that landed during this turn ends it: a staggered enemy plays none of its plan
            // that turn (SPEC §4.6a), and keeps the rest of it, as the turn-start stagger branch above does.
            if (enemyHalted(combat, enemy))
            {
                enemy.planDue = false;
                break;
            }
            const next = enemy.plannedMoves.shift();
            const def = EnemyDefinitionOf(combat.registries, enemy);
            presentIntent(combat, enemy, def, next.moveId);
            // The UI's "?" row (SPEC §4.6a): this follow-up's own read, rolled once by presentIntent, and what became of it.
            // No move id: a failed read must leave nothing about the move in state.
            let resolved = false;
            const traced = { read: perceptionRead(combat, enemy), outcome: 'played' };
            ((combat.followTrace ||= {})[enemy.id] ||= []).push(traced);
            const move = expandedEnemyMove(enemy, def.moves[next.moveId], next.moveId, combat);
            if (move.delay)
            {
                enemy.plannedMoves = [];
                traced.outcome = 'charging';
                startDelayedMove(combat, enemy, move, next.moveId);
            }
            else
            {
                const refusal = executeMovePayload(combat, enemy, move, next.moveId);
                traced.outcome = refusal || 'played';
                resolved = !refusal;
            }
            drainQueue(combat);
            if (resolved)
            {
                holdEnemyPlay(combat, cursor, enemy, move, next.moveId);
            }
            settleEnemyPlay(combat, cursor, enemy);
            if (Reactions.reactionPaused(combat))
            {
                return;
            }
            if (combat.result)
            {
                return;
            }
            consumeEnemyIntent(combat, enemy);
            trimEnemyPlanDuringTurn(combat, enemy);
        }
        if (enemy.plannedMoves?.length === 0)
        {
            enemy.planDue = false;
        }

        // Owner-relative turn-end hooks, then decay (perTurnEnd statuses the
        // player applied to an enemy tick down at the ENEMY's turn end).
        if (enemy.alive)
        {
            endEnemyBurdens(combat, enemy);
            proposalTurn(combat, enemy, 'end');
            fireOwnerHooks(combat, enemy, 'ownerTurnEnd');
            drainQueue(combat);
            ElementTurnEnd(combat, enemy); // element identity (W25)
            if (combat.result)
            {
                return;
            }
            if (enemy.alive)
            {
                S.decayAtTurnEnd(combat, enemy);
                ClearTurnAttributeBoosts(combat, enemy);
            }
            if (combat.combatExpansionVersion === 2)
            {
                Control.endControlTurn(combat, enemy);
            }
            // Broken ends with the turn whose action it lost: the enemy's Poise refills to full (Wave 3).
            if (enemy.alive)
            {
                EndBrokenWhenDue(combat, enemy);
            }
        }
    }

    combat.emit('enemyTurnEnd', { turn: combat.turn });
    // The player's Broken lasts through the round after the break (its short turn and the enemy phase that answers it).
    if (combat.player.alive)
    {
        EndBrokenWhenDue(combat, combat.player);
    }
    drainQueue(combat);
    delete combat.reactionCursor;
}

// Commit turn of a delayed move: telegraph stays, do the whileCharging part now, resolve the real
// payload on a later enemy turn.
function startDelayedMove(combat, enemy, move, moveId)
{
    let spPayment;
    if (core2ActionPolicyEnabled(combat))
    {
        const quote = Rounds.enemyMoveQuote(move, { enemy, moveId, combat });
        if (!Rounds.commitEnemySp(combat, enemy, moveId, quote.totalSp))
        {
            return 'refused';
        }
        spPayment = { sp: quote.sp, advanceSp: quote.advanceSp, totalSp: quote.totalSp };
    }
    const wc = (move.delay && move.delay.whileCharging) || {};
    const carrier = enemyMoveCarrier(enemy, move, moveId, combat);
    if (wc.block != null)
    {
        combat.enqueue({
            effect: { op: 'block', target: 'self', amount: wc.block },
            source: enemy,
            owner: enemy,
            target: combat.player,
            card: carrier,
            meta: { preparing: true },
        });
    }
    if (wc.barrier != null)
    {
        combat.enqueue({
            effect: { op: 'gainBarrier', target: 'self', amount: wc.barrier },
            source: enemy,
            owner: enemy,
            target: enemy,
            card: carrier,
            meta: { moveId, preparing: true },
        });
    }
    const chargingActions = (wc.effects || []).map(effect => ({
        effect,
        source: enemy,
        owner: enemy,
        target: combat.player,
        card: carrier,
        meta: { moveId, preparing: true },
    }));
    // Keep charging damage, statuses and generated pressure on one hit receipt.
    if (chargingActions.length)
    {
        enqueueExpandedAction(combat, chargingActions, {
            source: enemy,
            target: combat.player,
            carrier,
        });
    }
    enemy.pendingMove = {
        moveId,
        resolveOnTurn: combat.turn + (move.delay.turns != null ? move.delay.turns : 1),
        ...(spPayment ? { spPayment } : {}),
    };
    if (enemy.intent?.moveId === moveId)
    {
        enemy.intent = { ...enemy.intent, pending: true };
    }
}

// Enqueue a move's payload as ordinary actions (SPEC §3.9: only executed
// actions mutate). Order: damage hits, block, then effects.
// 'enemyMoveStarted' marks the acting enemy so the UI can pace playback
// one actor at a time (SPEC §7.4); content triggers may also key off it.
// A move puts its owner in its stance when it plays, before its effects resolve (as a card does).
function enterMoveStance(combat, enemy, carrier)
{
    if (!carrier.combatProfile?.maneuver || sameStance(enemy, carrier, combat))
    {
        return;
    }
    setCombatStance(combat, enemy, carrier);
}

function executeMovePayload(combat, enemy, move, moveId, { spPayment } = {})
{
    const prepaid = core2ActionPolicyEnabled(combat) && spPayment;
    const spCost = prepaid ? spPayment.sp : Rounds.enemyMoveSp(move, { enemy, moveId, combat });
    move = expandedEnemyMove(enemy, move, moveId, combat);
    const carrier = enemyMoveCarrier(enemy, move, moveId, combat);
    const actions = enemyMoveActions(combat, enemy, move, moveId, carrier);
    const rangeQuote = quoteRangeActions(combat, enemy, actions, {
        route: 'advance',
        preview: true,
    });
    const totalSp = spCost + (rangeQuote?.advanceSp || 0);
    // Rows (owner 2026-11-18): a back-row enemy holding Retreat stacks cannot close with the Advance an attack carries (that Advance
    // would only spend a stack), so a melee move that needs one is not played as if in range: the enemy plays its own step forward
    // (which spends one stack) when it can afford it, else the move is refused and spends nothing.
    // A charged (prepaid) melee resolving from the back row cannot reach either: it spends one stack as its approach and fizzles (its SP was paid at the charge).
    if (
        prepaid && BandsEnemyHeldBack(combat, enemy)
        && quoteRangeActions(combat, enemy, actions, { route: 'advance' })?.advanceSp > 0
    )
    {
        BandsEnemyAdvance(combat, enemy, 'advance');
        combat.emit('enemyMoveUnavailable', {
            sourceId: enemy.id,
            moveId,
            required: totalSp,
            available: Rounds.enemyAvailableSp(enemy),
            resource: 'range',
        });
        return 'refused';
    }
    if (!prepaid && rangeQuote?.advanceSp > 0 && BandsEnemyHeldBack(combat, enemy))
    {
        const def = EnemyDefinitionOf(combat.registries, enemy),
            closingId = def.rangeClosingMove,
            closing = def.moves[closingId];
        const closingEligible = closing && closingId !== moveId && !closing.reaction
            && (!closing.locked || enemy.unlockedMoves.includes(closingId))
            && closing.effects?.some(effect => effect.op === 'moveEngagement')
            && Rounds.enemyMoveSp(closing, { enemy, moveId: closingId, combat })
                <= Rounds.enemyAvailableSp(enemy);
        if (closingEligible)
        {
            return executeMovePayload(combat, enemy, closing, closingId);
        }
        combat.emit('enemyMoveUnavailable', {
            sourceId: enemy.id,
            moveId,
            required: totalSp,
            available: Rounds.enemyAvailableSp(enemy),
            resource: 'range',
        });
        return 'refused';
    }
    if (fixCoreEnabled(combat))
    {
        const available = core2ActionPolicyEnabled(combat)
            ? Rounds.enemyAvailableSp(enemy)
            : enemy.fixCoreStaminaRemaining ?? enemy.maxStamina
                ?? Rounds.enemyPool(EnemyDefinitionOf(combat.registries, enemy));
        const required = prepaid
            ? Math.max(0, (rangeQuote?.advanceSp || 0) - spPayment.advanceSp)
            : totalSp;
        // Rows (W25-BANDS): a back-row melee move is planned as the step forward when it needs one, so this swap is only the SP one: the move shown is the move done.
        if (!prepaid && rangeQuote?.advanceSp > 0 && required > available)
        {
            const def = EnemyDefinitionOf(combat.registries, enemy),
                closingId = def.rangeClosingMove,
                closing = def.moves[closingId];
            const closingEligible = !core2ActionPolicyEnabled(combat)
                || (!closing?.reaction
                    && (!closing?.locked || enemy.unlockedMoves.includes(closingId)));
            if (
                closingEligible && closing && closingId !== moveId
                && closing.effects?.some(effect => effect.op === 'moveEngagement')
                && Rounds.enemyMoveSp(closing, { enemy, moveId: closingId, combat }) <= available
            )
            {
                return executeMovePayload(combat, enemy, closing, closingId);
            }
        }
        if (required > available)
        {
            combat.emit('enemyMoveUnavailable', {
                sourceId: enemy.id,
                moveId,
                required,
                available,
                resource: 'sp',
            });
            return 'refused';
        }
        enemy.fixCoreStaminaRemaining = available - (prepaid ? required : spCost);
        enemy.stamina = enemy.fixCoreStaminaRemaining;
        // Owner 2026-11-06: the enemy visibly pays its move's SP before the move plays (the UI floats it and updates the SP meter).
        // The receipt covers the whole payment, the Advance surcharge included (acceptRangeActions deducts it with no receipt of
        // its own), so the amount and the SP left shown match enemy.fixCoreStaminaRemaining once the move has resolved.
        const paid = prepaid ? required : totalSp;
        if (paid > 0)
        {
            combat.emit('enemyStaminaSpent', {
                sourceId: enemy.id,
                moveId,
                amount: paid,
                remaining: available - paid,
                expectedLeft: available - paid,
            });
        }
        if (prepaid && combat.rangeState)
        {
            // The charge already paid its accepted price. Retain that payment when
            // it lands; only a newly required Advance surcharge is charged above.
            carrier.rangePlan = quoteRangeActions(combat, enemy, actions, { route: 'advance' });
            carrier.rangePlan.paid = {
                energy: spPayment.totalSp + required,
                stamina: spPayment.totalSp + required,
                mana: 0,
            };
        }
    }
    if (!allowBurdenMove(combat, enemy, spCost, move))
    {
        return 'blocked';
    }
    // movesHistory records ROLLS (maxConsecutive reads it); a roll a stagger
    // cancels never happens. This is what did — the inspector's history.
    const start = {
        sourceId: enemy.id,
        enemyId: enemy.enemyId,
        moveId,
        kind: move.intent,
        actionPreview: { ...previewEnemyAction(combat, enemy, moveId), spCost, totalSp },
    };
    if (!Reactions.usesReactions(combat))
    {
        (enemy.performedMoves ||= []).push(moveId);
        combat.emit('enemyMoveStarted', start);
    }
    carrier.rangeQuotedPlan = rangeQuote;
    carrier.rangeBaseCosts = { energy: spCost, stamina: spCost, mana: 0 };
    enterMoveStance(combat, enemy, carrier);
    const group = enqueueExpandedAction(combat, actions, {
        source: enemy,
        target: combat.player,
        carrier,
    });
    if (Reactions.usesReactions(combat) && group)
    {
        group.enemyMoveStart = start;
    }
}

export const TrimEnemyPlanDuringTurn = trimEnemyPlanDuringTurn;
export const EnemyPhase = enemyPhase;
