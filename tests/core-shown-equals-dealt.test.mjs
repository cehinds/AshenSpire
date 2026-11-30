// Owner, 2026-11-14: the number shown, the number floated and the HP that changes are one number, and the cost shown is the cost paid.
//   node --test tests/core-shown-equals-dealt.test.mjs
//
// (a) before every player card play the face number of each hit (previewCard against the aimed target) and the face cost are read; after it
//     resolves each hit's HP loss equals the number shown and the SP / MP spent equal the cost shown;
// (b) before every enemy action the intent number against the player is read (the enemyMoveStarted receipt); with reactions declined the
//     player's HP loss equals it, with a reaction taken it equals the number the prompt showed for that option;
// (c) for every damage event the floater model's number equals the HP lost, and a 0-HP hit that something absorbed yields the absorbed word;
// (d) named cases: Block, Poise, a defensive stance, a Counter stance, an undiscovered weakness, a multi-hit card, an ALL card with unequal
//     targets, an Evade stack, a farther target that needs Advance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch, previewCard } from '../src/engine/combat.js';
import { IncomingHpLoss } from '../src/engine/enemyIntentReceipt.js';
import { firstAffordableCard, botCardTargetId, refusalsFor } from '../tools/simbot.mjs';
import { guardHitFloatParts, outcomeKindForEvent } from '../src/ui/fx.js';
import { floaterWordShown } from '../src/ui/models/FloaterPolicyModel.js';
import { withoutWeaknesses } from './withoutWeaknesses.mjs';
import { summarizeCardOption } from '../src/ui/models/CardOptionSummaryModel.js';
import { projectCombatIntent } from '../src/ui/models/CombatIntentProjectionModel.js';
import { expandedEnemyMove, enemyMoveCarrier } from '../src/engine/combatCardTactics.js';
import { DragFaceQuote, DragFaceTargetId } from '../src/ui/models/DragFaceModel.js';
import { BreakCombatant, BREAK_STATUS_IDS } from '../src/engine/brokenRule.js';
import { FixCoreBrokenRules } from '../src/model/fixCoreMechanics.js';
import { WithMechAFactors } from './helpers/mech-a.mjs';
// Owner 2026-11-28 ships these factors neutral; the fights that price them set them.
const SAME_STANCE_FACTORS = { fixCore: ['sameStance'] };
const DEFEND_SMASH_FACTORS = { fixCore: ['smashVsDefensive'] };

const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
const reg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
const META = { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } };
const CLASSES = ['reaver', 'rogue', 'starseer', 'herald'];
const FIGHTS = 208;
const SMASH_TARGET_BLOCK = 10;
// The intents below read the stored move numbers, so the shown and dealt hit share one figure.
const SLASH_DAMAGE = reg.enemies.get('wanderingSoldier').moves.slash.damage;
const SCYTHE_PAIR = reg.enemies.get('cinderMantis').moves.scythePair;
const POOL = reg.encounters.all().filter(row => ['normal', 'elite'].includes(row.pool)).map(row =>
    row.enemies
);

function fightFor(classId, seed, enemyIds = null, { weaknesses = true } = {})
{
    const run = createRunState({ registries: reg, classId, seed, profileMeta: META });
    // A few of the class's own cards beside the starting deck, so multi-hit, ALL-enemy and spell cards are played too.
    const own = reg.cards.all().filter(card =>
        card.class === classId && card.type !== 'power' && !card.id.startsWith('core.')
    ).slice(seed % 7, (seed % 7) + 5);
    own.forEach((card, i) =>
        run.deck.push({ instanceId: `x${i}`, cardId: card.id, upgraded: false })
    );
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(seed),
        enemyIds: enemyIds || POOL[seed % POOL.length],
    });
    return weaknesses ? combat : withoutWeaknesses(combat);
}

const livingEnemies = combat => combat.enemies.filter(enemy => enemy.alive);
const isRefusal = error =>
    !!error?.playRefusal || /refus|cannot|not enough|illegal|unknown/i.test(String(error?.message));

/** What the face says before `cardInstanceId` is played at `targetId`: per-enemy damage sequences and the three costs. */
function faceOf(combat, cardInstanceId, targetId)
{
    const preview = previewCard(combat, cardInstanceId, targetId, undefined, {
        rangeRoute: 'advance',
    });
    // Rows that only run when a condition holds are priced at their potential value, so the rows are kept apart: `rows` per enemy, in order.
    const perEnemy = new Map(), rows = new Map();
    preview.values.forEach((row, index) =>
    {
        if (
            row.op !== 'damage' || row.target === 'self' || row.target === 'randomEnemy'
            || row.target === 'ally'
        )
        {
            return;
        }
        for (const [id, hits] of Object.entries(row.perTargetHitDamages || {}))
        {
            if (row.target === 'enemy' && id !== targetId)
            {
                continue;
            }
            const list = hits.map(Math.floor);
            perEnemy.set(id, [...(perEnemy.get(id) || []), ...list]);
            rows.set(id, [...(rows.get(id) || []), {
                hits: list,
                conditional: !!preview.chargedEffects?.[index]?.if,
            }]);
        }
    });
    return {
        preview,
        perEnemy,
        rows,
        energy: preview.costIsX ? null : preview.cost,
        stamina: preview.costIsX ? null : preview.staminaCost || 0,
        mana: preview.manaCost || 0,
    };
}

const sum = (events, type) =>
    events.filter(event => event.type === type).reduce(
        (total, event) => total + (event.amount || 0),
        0,
    );

const enemyAlive = (combat, id) => !!combat.enemies.find(row => row.id === id)?.alive;

/** Plays one card and asserts the face against what happened. Returns false when the engine refused the play. */
function playChecked(combat, card, targetId, tally, label)
{
    let face;
    try
    {
        face = faceOf(combat, card.instanceId, targetId);
    }
    catch (error)
    {
        if (isRefusal(error))
        {
            return false;
        }
        throw error;
    }
    const def = face.preview.resolvedDefinition;
    const counterCard = def?.cardTags?.includes?.('maneuver:counter')
        || face.preview.type === 'counter' || face.preview.values.some(row => row.counterReturn);
    const enemiesBefore = new Map(combat.enemies.map(enemy => [enemy.id, enemy.hp]));
    const start = combat.eventLog.length;
    try
    {
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: card.instanceId,
            targetId,
            rangeRoute: 'advance',
        });
    }
    catch (error)
    {
        if (isRefusal(error))
        {
            return false;
        }
        throw error;
    }
    // An enemy that answers the card with a reaction of its own changes the target mid-card, which no face can price: the prompt is declined
    // and only the cost is compared for that play.
    let safety = 0;
    while (combat.pendingReaction && safety++ < 20)
    {
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    const events = combat.eventLog.slice(start);
    const enemyAnswered = events.some(event => event.type === 'combatEnemyReactionStacked');
    const played = events.findIndex(event => event.type === 'cardPlayed');
    assert.ok(played >= 0, `${label}: the card was played`);
    // (a) cost: what the face said is what was spent.
    const paid = events.slice(0, played);
    if (face.energy !== null)
    {
        assert.equal(
            sum(paid, 'energySpent'),
            face.energy,
            `${label}: ${card.cardId} energy paid equals the face cost`,
        );
        assert.equal(
            sum(paid, 'staminaSpent'),
            face.stamina,
            `${label}: ${card.cardId} stamina paid equals the face cost`,
        );
        assert.equal(
            sum(paid, 'manaSpent'),
            face.mana,
            `${label}: ${card.cardId} mana paid equals the face cost`,
        );
        tally.costs++;
    }
    // (a) damage: each hit's HP loss equals the number shown.
    if (!counterCard && !enemyAnswered)
    {
        const dealt = new Map();
        // A Counter's return can stagger the player in the middle of a multi-hit card, which changes the later hits (no matching-stance bonus,
        // Vulnerable): the hits from that point are another action's business, and the ones before it must match the face.
        const cut = events.findIndex(event => event.type === 'playerStaggered');
        // Likewise a weakness stagger (enemyStaggered, cause 'weakness') lands after the hit that found the weakness: the face does not price
        // weakness effects, so that target's later hits (Staggered, Vulnerable) are compared no further. Seen once the halved base damage
        // (owner, 2026-11-17) moved which Poise a multi-hit spell breaks (starseer seed 154, Star Shower).
        const weaknessStaggered = new Set();
        for (const event of cut >= 0 ? events.slice(0, cut) : events)
        {
            if (event.type === 'enemyStaggered' && event.cause === 'weakness')
            {
                weaknessStaggered.add(event.targetId);
            }
            // Divine's Poise-break Smite belongs to the preceding contact. The quote
            // includes this direct HP rider, emitted separately from damageDealt.
            if (event.type === 'elementSmite' && event.sourceId === 'player')
            {
                const hits = dealt.get(event.targetId);
                if (hits?.length)
                {
                    hits[hits.length - 1] += event.amount;
                }
            }
            if (
                event.type !== 'damageDealt' || event.sourceId !== 'player'
                || event.cardInstanceId !== card.instanceId || !event.isAttack
            )
            {
                continue;
            }
            if (weaknessStaggered.has(event.targetId))
            {
                continue;
            }
            (dealt.get(event.targetId) || dealt.set(event.targetId, []).get(event.targetId)).push(
                event.hpLoss,
            );
        }
        // An Evade stack cancels a hit outright (an attackMissed event, no damage event): the face priced those leading hits at 0.
        const evaded = new Map();
        for (const event of events)
        {
            if (event.type === 'attackMissed' && event.cardInstanceId === card.instanceId)
            {
                evaded.set(event.targetId, (evaded.get(event.targetId) || 0) + 1);
            }
        }
        for (const [id, priced] of face.perEnemy)
        {
            const gone = Math.min(evaded.get(id) || 0, priced.length);
            assert.ok(
                priced.slice(0, gone).every(amount => amount === 0),
                `${label}: ${card.cardId} -> ${id} the ${gone} evaded hit(s) were priced at 0 (${priced})`,
            );
            const got = dealt.get(id) || [];
            // The rows' hits, without the leading ones an Evade stack cancelled.
            let skip = gone;
            const list = (face.rows.get(id) || []).map(row =>
            {
                const drop = Math.min(skip, row.hits.length);
                skip -= drop;
                return { conditional: row.conditional, hits: row.hits.slice(drop) };
            });
            // A conditional row that did not run is not dealt: the hits are the rows' hits with each such row either run or skipped. Hits a death
            // cuts off the end are not dealt either.
            const explains = (at, from) =>
            {
                if (from === got.length)
                {
                    return true;
                }
                if (at === list.length)
                {
                    return false;
                }
                const { hits, conditional } = list[at];
                const take = Math.min(hits.length, got.length - from);
                return (got.slice(from, from + take).every((amount, i) => amount === hits[i])
                    && explains(at + 1, from + take)) || (conditional && explains(at + 1, from));
            };
            assert.ok(
                explains(0, 0),
                `${label}: ${card.cardId} -> ${id} HP lost per hit [${got}] equals the face [${priced}]`,
            );
            const sure = list.filter(row => !row.conditional).reduce(
                (n, row) => n + row.hits.length,
                0,
            );
            // A fight the target's own Counter reply ended (the player fell mid-card) cuts the remaining hits off like a death does.
            if (enemyAlive(combat, id) && cut < 0 && !weaknessStaggered.has(id) && !combat.result)
            {
                assert.ok(
                    got.length >= sure,
                    `${label}: ${card.cardId} -> ${id} hits are missing without a death`,
                );
            }
            tally.hits += got.length;
        }
        void enemiesBefore;
    }
    return true;
}

/** (c) every damage event's floater number is the HP lost; a 0-HP hit something absorbed shows the absorbed word. */
function checkFloaters(events, tally, label)
{
    for (const event of events)
    {
        if (event.type !== 'damageDealt')
        {
            continue;
        }
        const parts = guardHitFloatParts(event, 0);
        // The HP actually lost: a killing blow's overkill is not part of it.
        const lost = Number.isFinite(event.hpRemoved)
            ? Math.min(event.hpLoss, event.hpRemoved)
            : event.hpLoss;
        if (lost > 0)
        {
            assert.equal(parts.damage?.text, `-${lost}`, `${label}: the floater is the HP lost`);
        }
        else if (event.hpLoss > 0)
        {
            assert.equal(
                parts.damage,
                null,
                `${label}: a hit on an already-empty target floats no number`,
            );
        }
        else
        {
            assert.equal(parts.damage, null, `${label}: a hit that cost no HP floats no number`);
            if ((event.blocked || 0) > 0 || (event.poiseAbsorbed || 0) > 0)
            {
                assert.equal(
                    floaterWordShown(outcomeKindForEvent(event)),
                    'blocked',
                    `${label}: a hit absorbed whole shows the Blocked word ${
                        JSON.stringify({
                            ...event,
                            abilityBefore: undefined,
                            cardTags: undefined,
                            rangeOrigin: undefined,
                            damageReceipt: undefined,
                        })
                    }`,
                );
            }
        }
        tally.floaters++;
    }
}

/**
 * (b) walks an enemy turn's events: each action's opening receipt (enemyMoveStarted / combatHitStarted) names the HP the player will lose;
 * the player's HP lost in that action equals it, or the number the taken reaction's option showed.
 */
/** A prompt and the contact it answers share one key: a Broken player prices each hit of one action differently, so one number per source is not enough. */
const reactionKey = (sourceId, preview) => `${sourceId}/${preview?.contactIndex ?? ''}`;

// A multi-contact action can prompt twice under one key (a re-planned contact starts again at index 0): the numbers queue, in the order the prompts came.
const noteReaction = (map, key, amount) => map.set(key, [...(map.get(key) || []), amount]);

function checkEnemyActions(events, reactionNumbers, tally, label)
{
    let action = null;
    let contact = null;
    const settle = (row, what) =>
    {
        if (!row)
        {
            return;
        }
        const want = row.reaction !== undefined ? row.reaction : row.shown;
        assert.equal(
            row.lost,
            want,
            `${label}: ${what} ${row.moveId} cost the player ${row.lost} HP, the intent said ${want}${
                row.reaction !== undefined ? ' (the taken reaction option)' : ''
            }`,
        );
        tally.actions++;
    };
    for (const event of events)
    {
        if (event.type === 'combatReactionOffered')
        {
            continue;
        }
        if (
            (event.type === 'enemyMoveStarted' || event.type === 'combatHitStarted')
            && event.intentPreview
        )
        {
            const shown = IncomingHpLoss(event.intentPreview);
            const key = reactionKey(event.sourceId, event.intentPreview);
            const row = shown === null
                ? null
                : { moveId: event.moveId, shown, lost: 0, reaction: reactionNumbers.get(key)?.[0] };
            if (event.intentPreview.damageScope === 'contact')
            {
                settle(contact, 'contact');
                contact = row;
            }
            else
            {
                settle(action, 'action');
                action = row;
            }
            if (row && reactionNumbers.has(key))
            {
                const left = reactionNumbers.get(key).slice(1);
                if (left.length)
                {
                    reactionNumbers.set(key, left);
                }
                else
                {
                    reactionNumbers.delete(key);
                }
            }
        }
        if (
            event.type === 'damageDealt' && event.targetId === 'player'
            && event.sourceId !== 'player'
        )
        {
            if (action)
            {
                action.lost += event.hpLoss;
            }
            if (contact)
            {
                contact.lost += event.hpLoss;
            }
        }
        if (event.type === 'enemyMoveEnded')
        {
            settle(contact, 'contact');
            settle(action, 'action');
            action = contact = null;
        }
    }
    settle(contact, 'contact');
    settle(action, 'action');
}

/**
 * The number each attacking enemy shows on its intent as the player's turn ends (the screen's own projectCombatIntent) is what its first action
 * then costs the player, enemies acting in order: a later attacker's number already holds the Block and Poise the earlier ones spend.
 */
function forecastBeforeTurn(combat)
{
    const out = new Map();
    // An armed Counter answers the first hit it covers, kills or staggers the attacker mid-phase and moves what the next one meets; that
    // interplay is priced per action at its own receipt (checkEnemyActions), not forecast across the turn.
    if (combat.player.combatCounter?.charges > 0)
    {
        return out;
    }
    for (const enemy of livingEnemies(combat))
    {
        if (enemy.intent?.kind !== 'attack' || enemy.intent.damage == null)
        {
            continue;
        }
        const projection = projectCombatIntent(combat, enemy.id);
        const shown = projection?.projectedDamage;
        if (shown && shown.basis === 'hp' && Number.isFinite(shown.max) && shown.min === shown.max)
        {
            out.set(enemy.id, {
                moveId: enemy.intent.moveId,
                shown: shown.max,
                hits: projection.hitDamages,
                playerHp: combat.player.hp,
            });
        }
    }
    return out;
}
function checkForecast(forecast, events, tally, label)
{
    for (const [id, { moveId, shown, hits, playerHp }] of forecast)
    {
        const start = events.findIndex(event =>
            event.type === 'enemyMoveStarted' && event.sourceId === id
        );
        if (start < 0 || events[start].moveId !== moveId)
        {
            continue;
        }
        const contacts = [];
        for (const event of events.slice(start + 1))
        {
            if (event.type === 'enemyMoveEnded' && event.sourceId === id)
            {
                break;
            }
            if (
                event.type === 'damageDealt' && event.sourceId === id
                && event.targetId === 'player'
            )
            {
                contacts.push(event);
            }
        }
        const lost = contacts.reduce((total, event) => total + event.hpLoss, 0);
        if (
            lost !== shown
            && events.some(event => event.type === 'combatEnd' && event.victory === false)
        )
        {
            // Like a player multi-hit killing its target, defeat cancels the remaining contacts.
            // Require the exact promised prefix and prove its final contact took the player's remaining HP.
            assert.ok(
                hits?.length > 1 && contacts.length > 0 && contacts.length < hits.length,
                `${label}: defeat cut a multi-hit action short`,
            );
            assert.equal(
                hits.reduce((total, hit) => total + hit, 0),
                shown,
                `${label}: per-hit forecast accounts for the full intent`,
            );
            assert.deepEqual(
                contacts.map(event => event.hpLoss),
                hits.slice(0, contacts.length),
                `${label}: every executed contact matches its forecast`,
            );
            const final = contacts.at(-1);
            let remaining = playerHp;
            for (const event of events.slice(0, events.indexOf(final)))
            {
                if (event.targetId !== 'player')
                {
                    continue;
                }
                if (event.type === 'damageDealt')
                {
                    remaining -= event.hpRemoved;
                }
                else if (event.type === 'hpLost' && event.cause !== 'attack')
                {
                    remaining -= event.amount;
                }
                else if (event.type === 'healed')
                {
                    remaining += event.amount;
                }
            }
            assert.ok(
                remaining > 0 && final.hpRemoved > 0 && final.hpLoss >= remaining,
                `${label}: the final contact is lethal`,
            );
            assert.equal(
                final.hpRemoved,
                remaining,
                `${label}: the final contact removes exactly the remaining HP`,
            );
            assert.equal(
                events.filter(event => event.type === 'damageDealt' && event.targetId === 'player')
                    .at(-1),
                final,
                `${label}: no contact follows defeat`,
            );
        }
        else
        {
            assert.equal(
                lost,
                shown,
                `${label}: ${id} ${moveId} was shown at ${shown} and cost the player ${lost}`,
            );
        }
        tally.forecasts++;
    }
}

function playFight(
    classId,
    seed,
    tally,
    takeReactions = Math.floor(seed / CLASSES.length) % 4 === 1,
)
{
    const combat = fightFor(classId, seed);
    const label = `${classId} seed ${seed}`;
    // Take reactions across each class, with more turns left for unassisted pre-turn intent checks.
    for (let turn = 0; turn < 5 && !combat.result; turn++)
    {
        const refused = refusalsFor(combat);
        // With no cost minimum (owner 2026-11-22) the bot can afford every reaction card on its own turn and spends them all, so no prompt would ever reach the enemy turn: keep them in hand.
        for (const held of combat.piles.hand)
        {
            if ((reg.cards.get(held.cardId)?.tags || []).includes('trait:reaction'))
            {
                refused.add(held.instanceId);
            }
        }
        for (let plays = 0; plays < 12 && !combat.result && combat.phase === 'player'; plays++)
        {
            if (combat.pendingReaction || combat.pendingCardChoice || combat.pendingAbilityDiscard)
            {
                break;
            }
            const card = firstAffordableCard(reg, combat, refused);
            if (!card)
            {
                break;
            }
            const living = livingEnemies(combat);
            if (!living.length)
            {
                break;
            }
            const targetId = botCardTargetId(
                reg,
                combat,
                card,
                living[(turn + plays) % living.length].id,
            );
            const mark = combat.eventLog.length;
            if (!playChecked(combat, card, targetId, tally, label))
            {
                refused.add(card.instanceId);
            }
            checkFloaters(combat.eventLog.slice(mark), tally, label);
            if (combat.pendingReaction || combat.pendingCardChoice || combat.pendingAbilityDiscard)
            {
                break;
            }
        }
        if (combat.result)
        {
            break;
        }
        // End the turn; every enemy action resolves, pausing at each reaction prompt.
        const mark = combat.eventLog.length;
        const reactionNumbers = new Map();
        let safety = 0;
        const forecast = takeReactions ? new Map() : forecastBeforeTurn(combat);
        if (combat.phase === 'player' && !combat.pendingReaction)
        {
            dispatch(combat, { type: 'endTurn' });
        }
        while (
            (combat.pendingReaction || combat.pendingCardChoice || combat.pendingAbilityDiscard)
            && safety++ < 40 && !combat.result
        )
        {
            if (combat.pendingReaction)
            {
                const offer = combat.pendingReaction;
                const option = takeReactions
                    ? offer.options.find(row => Number.isFinite(row.incomingHp))
                    : null;
                // The prompt states the incoming action and each option's result as the HP the player will lose.
                if (Number.isFinite(offer.incomingHp))
                {
                    assert.ok(offer.incomingHp >= 0, `${label}: the prompt's incoming HP`);
                }
                // The prompt's top-level "Lose N HP" is what skipping it costs; an option's number is what taking it costs (checked per action below).
                if (option)
                {
                    noteReaction(
                        reactionNumbers,
                        reactionKey(offer.sourceId, offer.intentPreview),
                        option.incomingHp,
                    );
                    tally.reactions++;
                }
                else if (Number.isFinite(offer.incomingHp))
                {
                    noteReaction(
                        reactionNumbers,
                        reactionKey(offer.sourceId, offer.intentPreview),
                        offer.incomingHp,
                    );
                    tally.skipped = (tally.skipped || 0) + 1;
                }
                dispatch(combat, {
                    type: 'chooseReaction',
                    offerId: offer.id,
                    optionId: option ? option.id : null,
                });
            }
            else if (combat.pendingCardChoice)
            {
                const pending = combat.pendingCardChoice;
                dispatch(combat, {
                    type: 'chooseCards',
                    cardInstanceIds: pending.candidateIds.slice(0, pending.count),
                });
            }
            else
            {
                dispatch(combat, { type: 'chooseDiscard', cardInstanceIds: [] });
            }
        }
        const events = combat.eventLog.slice(mark);
        checkFloaters(events, tally, label);
        // With a reaction taken the number to match is the option's; a multi-action turn mixes both, so only the actions with no reaction are
        // compared against their own intent receipt, and the reaction ones against the option.
        checkEnemyActions(events, reactionNumbers, tally, label);
        checkForecast(forecast, events, tally, label);
        reactionNumbers.clear();
    }
}

test(`${FIGHTS} seeded fights across the four classes: face = dealt, intent = lost, floater = HP lost, cost shown = cost paid`, () =>
{
    const tally = { hits: 0, costs: 0, actions: 0, floaters: 0, reactions: 0, forecasts: 0 };
    for (let i = 0; i < FIGHTS; i++)
    {
        playFight(CLASSES[i % CLASSES.length], 100 + i, tally);
    }
    if (process.env.TALLY)
    {
        console.log(JSON.stringify(tally));
    }
    assert.ok(tally.hits > 300, `enough damaging hits were checked: ${tally.hits}`);
    assert.ok(tally.costs > 400, `enough costs were checked: ${tally.costs}`);
    assert.ok(
        tally.skipped > 0,
        'at least one reaction prompt was skipped and checked against its top-level number',
    );
    assert.ok(
        tally.forecasts > 60,
        `enough shown intents were compared with what they cost: ${tally.forecasts}`,
    );
    assert.ok(tally.actions > 150, `enough enemy actions were checked: ${tally.actions}`);
    assert.ok(tally.floaters > 300, `enough floaters were checked: ${tally.floaters}`);
});

test('a predecessor lost to control does not over-promise the next enemy attack', () =>
{
    const tally = { hits: 0, costs: 0, actions: 0, floaters: 0, reactions: 0, forecasts: 0 };
    // This seed holds Block that the first enemy would spend were it to recover and attack.
    playFight('herald', 247, tally, false);
    assert.ok(tally.actions > 0, 'resolved enemy contacts still have exact HP quotes');
});

test('the later intent accounts for control, Freeze, Shock and owner-start hooks without drawing RNG', () =>
{
    const { combat } = fixture({
        classId: 'herald',
        enemies: ['wanderingSoldier', 'wanderingSoldier'],
    });
    combat.player.block = 3;
    const [first, later] = combat.enemies;
    for (const enemy of [first, later])
    {
        const move = expandedEnemyMove(
            enemy,
            reg.enemies.get(enemy.enemyId).moves.slash,
            'slash',
            combat,
        );
        enemy.intent = {
            ...enemy.intent,
            kind: 'attack',
            moveId: 'slash',
            damage: 12,
            hits: 1,
            combatProfile: enemyMoveCarrier(enemy, move, 'slash', combat).combatProfile,
        };
        enemy.plannedMoves = [];
        enemy.knowledgeAction = {
            serial: 1,
            reads: { [combat.playerKey || 'player']: { visibility: 'exact' } },
        };
    }
    const counters = combat.rng.getCounters();
    const forecast = () => projectCombatIntent(combat, later.id)?.projectedDamage;
    const open = forecast();
    assert.ok(Number.isFinite(open?.max));
    first.statuses.sleep = { stacks: 1 };
    const locked = forecast();
    assert.deepEqual(
        { damage: locked?.max, label: locked?.label, uncertain: locked?.uncertain },
        { damage: null, label: '?', uncertain: true },
    );
    first.statusControl.resolveNextTurn = true;
    const ready = forecast();
    assert.equal(ready?.max, open.max, 'scheduled Resolve allows the first attack to spend Block');
    first.skipNextTurn = true;
    const skipped = forecast();
    assert.equal(
        skipped?.max,
        ready.max - 3,
        'a known skip preserves all three Block for the later attack',
    );
    first.skipNextTurn = false;
    first.statuses = { freeze: { stacks: 1 } };
    assert.equal(
        forecast()?.max,
        skipped.max,
        'Freeze deterministically skips the first attack before decay',
    );
    first.statuses = { shock: { stacks: 1 } };
    const shocked = forecast();
    assert.deepEqual(
        { damage: shocked?.max, label: shocked?.label, uncertain: shocked?.uncertain },
        { damage: null, label: '?', uncertain: true },
    );
    const chancePerStack = combat.fixCoreRules.elements.shock.actionLossChancePerStack;
    first.statuses.shock.stacks = Math.ceil(100 / chancePerStack);
    assert.equal(forecast()?.max, skipped.max, 'certain Shock loss also preserves Block');
    first.hp = 2;
    first.statuses = { crimsonBlight: { stacks: 2, duration: 2 } };
    const beforeOwnerHook = forecast();
    assert.deepEqual(
        {
            damage: beforeOwnerHook?.max,
            label: beforeOwnerHook?.label,
            uncertain: beforeOwnerHook?.uncertain,
        },
        { damage: null, label: '?', uncertain: true },
    );
    assert.equal(combat.player.block, 3);
    assert.equal(first.hp, 2, 'the forecast never runs the hook on the live enemy');
    assert.deepEqual(combat.rng.getCounters(), counters, 'previews consume no live RNG');
    const mark = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    while (combat.pendingReaction)
    {
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    const events = combat.eventLog.slice(mark);
    assert.ok(
        events.some(event =>
            event.type === 'enemyDied' && event.targetId === first.id
            && event.triggeredBy?.id === 'crimsonBlight'
        ),
    );
    assert.ok(
        !events.some(event => event.type === 'enemyMoveStarted' && event.sourceId === first.id),
    );
    const actual = { actions: 0 };
    checkEnemyActions(events, new Map(), actual, 'the survivor committed attack');
    assert.ok(actual.actions > 0, 'the surviving enemy still gets an exact committed receipt');
});

test('a lethal enemy multi-hit stops at the exact forecast prefix while a survivor takes the full intent', () =>
{
    for (const hp of [1, 100])
    {
        const combat = fightFor('starseer', 162, ['cinderMantis']);
        WithMechAFactors(combat, SAME_STANCE_FACTORS);
        const enemy = combat.enemies[0];
        enemy.plannedMoves = [];
        enemy.planDue = true;
        const move = expandedEnemyMove(
            enemy,
            reg.enemies.get(enemy.enemyId).moves.scythePair,
            'scythePair',
            combat,
        );
        enemy.intent = {
            ...enemy.intent,
            kind: 'attack',
            moveId: 'scythePair',
            damage: SCYTHE_PAIR.damage,
            hits: SCYTHE_PAIR.hits,
            combatProfile: enemyMoveCarrier(enemy, move, 'scythePair', combat).combatProfile,
        };
        combat.player.hp = hp;
        combat.player.maxHp = 100;
        combat.player.block = 0;
        combat.player.statuses = {};
        combat.player.persistentPoise = { value: 18, max: 18, barrierBonus: 15 };
        combat.player.combatStance = { maneuver: 'sweep', camp: 'physical', range: 'melee' };
        const forecast = forecastBeforeTurn(combat);
        // Current tier tuning still produces two equal contacts, each costing 4 HP after mitigation.
        assert.deepEqual(forecast.get(enemy.id).hits, [4, 4]);
        assert.equal(forecast.get(enemy.id).shown, 8);
        const start = combat.eventLog.length;
        dispatch(combat, { type: 'endTurn' });
        while (combat.pendingReaction)
        {
            dispatch(combat, {
                type: 'chooseReaction',
                offerId: combat.pendingReaction.id,
                optionId: null,
            });
        }
        const events = combat.eventLog.slice(start);
        const contacts = events.filter(event =>
            event.type === 'damageDealt' && event.sourceId === enemy.id
            && event.targetId === 'player'
        );
        assert.deepEqual(contacts.map(event => event.hpLoss), hp === 1 ? [4] : [4, 4]);
        assert.deepEqual(contacts.map(event => event.hpRemoved), hp === 1 ? [1] : [4, 4]);
        assert.equal(combat.player.hp, hp === 1 ? 0 : 92);
        assert.equal(combat.result, hp === 1 ? 'defeat' : null);
        const tally = { forecasts: 0, actions: 0, floaters: 0 };
        checkForecast(forecast, events, tally, `enemy two-hit HP ${hp}`);
        checkEnemyActions(events, new Map(), tally, `enemy two-hit HP ${hp}`);
        checkFloaters(events, tally, `enemy two-hit HP ${hp}`);
        assert.equal(tally.forecasts, 1);
    }
});

// ---- (d) the named cases, each on a fixture that sets exactly that state ----------------------------------------------------------

function fixture(
    {
        classId = 'reaver',
        enemies = ['wanderingSoldier'],
        hand = 'core.strike',
        weaknesses = false,
    } = {},
)
{
    const combat = fightFor(classId, 7, enemies, { weaknesses });
    combat.enemies.forEach(enemy =>
    {
        Object.assign(enemy, {
            hp: 400,
            maxHp: 400,
            block: 0,
            statuses: {},
            attributes: { ...enemy.attributes, dexterity: 0 },
            persistentPoise: { value: 0, max: 20 },
        });
        delete enemy.combatStance;
        delete enemy.combatCounter;
    });
    combat.player.energy = 9;
    combat.player.stamina = 9;
    combat.player.mana = 9;
    combat.player.hp = 100;
    combat.player.maxHp = 100;
    const card = combat.piles.hand[0];
    card.cardId = hand;
    card.upgraded = false;
    return { combat, card };
}
const check = (combat, card, targetId, label) =>
{
    const tally = { hits: 0, costs: 0 };
    assert.ok(playChecked(combat, card, targetId, tally, label), `${label}: the card was played`);
    return tally;
};

test('a target with Block, a target with Poise, and both', () =>
{
    for (
        const [label, state] of [
            ['Block', { block: 5 }],
            ['Poise', { persistentPoise: { value: 10, max: 20 } }],
            ['Block and Poise', { block: 5, persistentPoise: { value: 10, max: 20 } }],
        ]
    )
    {
        const { combat, card } = fixture();
        Object.assign(combat.enemies[0], state);
        const open = fixture().combat; // the same hit on the same target with no Block or Poise
        if (state.persistentPoise)
        {
            for (const world of [combat, open])
            {
                world.enemies[0].combatStance = {
                    maneuver: 'counter',
                    camp: 'physical',
                    range: 'melee',
                };
            }
        }
        const undefended = faceOf(open, open.piles.hand[0].instanceId, 'e1').perEnemy.get('e1')[0];
        const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1');
        assert.ok(
            shown[0] < undefended,
            `${label}: the face already is the HP after defences (${shown} against ${undefended})`,
        );
        assert.ok(check(combat, card, 'e1', label).hits >= 1);
    }
});

test('with Poise off a Smash into Block shows no break and breaks none: the face is the HP lost', () =>
{
    const shipped = resolveGameProfile('core');
    const shippedReg = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, shipped)),
        shipped,
    );
    const run = createRunState({
        registries: shippedReg,
        classId: 'reaver',
        seed: 7,
        profileMeta: META,
    });
    const rng = createRng(7);
    const combat = withoutWeaknesses(
        createRunCombat({ registries: shippedReg, run, rng, enemyIds: ['wanderingSoldier'] }),
    );
    const [target] = combat.enemies;
    Object.assign(target, { hp: 400, maxHp: 400, block: SMASH_TARGET_BLOCK, statuses: {} });
    Object.assign(combat.player, { energy: 9, stamina: 9, mana: 9, hp: 100, maxHp: 100 });
    const card = combat.piles.hand[0];
    card.cardId = 'core.smash';
    card.upgraded = false;
    const shownDef = faceOf(combat, card.instanceId, target.id).preview.resolvedDefinition;
    assert.ok(
        shownDef.effects.every(effect => effect.breakBlock == null),
        'the face carries no Block break',
    );
    const start = combat.eventLog.length;
    assert.ok(check(combat, card, target.id, 'Poise-off Smash').hits >= 1);
    const broken = combat.eventLog.slice(start).filter(event =>
        event.type === 'damageDealt' && event.blockBroken > 0
    );
    assert.deepEqual(broken, [], 'no hit breaks Block while Poise is off');
});

test('a target in a defensive stance', () =>
{
    for (const hand of ['core.strike', 'greatswordSunderingHew', 'core.reaverSpecial'])
    {
        const { combat, card } = fixture({ hand });
        WithMechAFactors(combat, DEFEND_SMASH_FACTORS);
        combat.enemies[0].combatStance = { maneuver: 'defend', camp: 'physical', range: 'melee' };
        const open = fixture({ hand }).combat; // the same hit with no stance, for comparison
        // An Idle target takes the stance weakness (theme B, 2026-11-17); the comparison is with a target that has none, so it is left out here.
        delete open.fixCoreRules.stanceBenefits.neutral.damageTakenMultiplier;
        const baseline = faceOf(open, open.piles.hand[0].instanceId, 'e1').perEnemy.get('e1')[0];
        const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1')[0];
        if (hand !== 'core.strike')
        {
            assert.notEqual(
                shown,
                baseline,
                `${hand}: the Defend stance moves the face (${shown} against ${baseline})`,
            );
        }
        check(combat, card, 'e1', `defensive stance ${hand}`);
    }
});

test('a target in a Counter stance', () =>
{
    const { combat, card } = fixture();
    combat.enemies[0].combatStance = { maneuver: 'counter', camp: 'physical', range: 'melee' };
    combat.enemies[0].combatCounter = {
        charges: 1,
        expiresOnOwnerCycle: 9,
        carrier: { combatProfile: { camp: 'physical', maneuver: 'counter', range: 'melee' } },
        serial: 1,
    };
    check(combat, card, 'e1', 'Counter stance');
});

test('an undiscovered weakness counts in the number shown and in the hit dealt', () =>
{
    const { combat, card } = fixture({ weaknesses: true });
    const enemy = combat.enemies[0];
    enemy.weaknesses = [
        { to: 'slashing', effect: 'damage', amount: 25 },
        { to: 'blunt', effect: 'damage', amount: 25 },
    ];
    const none = fixture().combat;
    const plain = faceOf(none, none.piles.hand[0].instanceId, 'e1').perEnemy.get('e1')[0];
    const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1')[0];
    assert.ok(shown > plain, `the weakness is in the number: ${shown} > ${plain}`);
    const faceOnly = row => row.preview.values.find(v => v.op === 'damage').faceValue;
    assert.ok(
        faceOnly(faceOf(combat, card.instanceId, 'e1'))
            > faceOnly(faceOf(none, none.piles.hand[0].instanceId, 'e1')),
        'the weakness (undiscovered too) is in the face',
    );
    check(combat, card, 'e1', 'weakness');
});

test('a multi-hit card shows each hit and each hit lands for it', () =>
{
    const { combat, card } = fixture({ classId: 'starseer', hand: 'supernova' });
    combat.enemies[0].block = 4;
    combat.enemies[0].persistentPoise = { value: 6, max: 20 };
    combat.player.energy = 3;
    combat.player.stamina = 3;
    combat.player.mana = 9;
    const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1');
    assert.ok(shown.length >= 2, `several hits are shown: ${shown}`);
    assert.ok(check(combat, card, 'e1', 'multi-hit').hits >= 2);
});

test('an ALL card with unequal targets: the face is one number (yours); each enemy quote is what that enemy loses', async () =>
{
    const { cardFaceLines } = await import('../src/model/cardFaceText.js');
    const { combat, card } = fixture({
        enemies: ['wanderingSoldier', 'wanderingSoldier', 'wanderingSoldier'],
        hand: 'core.sweep',
    });
    combat.enemies[1].block = 5;
    combat.enemies[2].persistentPoise = { value: 8, max: 20 };
    const face = faceOf(combat, card.instanceId, undefined);
    const lines = cardFaceLines(face.preview.resolvedDefinition, face.preview, reg).map(line =>
        line.html.replace(/<[^>]+>/g, '')
    ).join(' | ');
    const perEnemy = [...face.perEnemy.values()].map(hits => hits[0]);
    assert.ok(new Set(perEnemy).size > 1, `the enemies lose different amounts: ${perEnemy}`);
    assert.doesNotMatch(lines, /\d+-\d+/, `the face is one number, not min-max: ${lines}`);
    const faceRow = face.preview.values.find(row => row.op === 'damage');
    assert.ok(
        faceRow.faceValue > Math.min(...perEnemy),
        'the face is the attacker-side figure, above what the defended enemies lose',
    );
    const events = [];
    const start = combat.eventLog.length;
    const tally = { hits: 0, costs: 0 };
    assert.ok(playChecked(combat, card, undefined, tally, 'ALL'), 'played');
    void events;
    void start;
    assert.ok(tally.hits >= 3, `every enemy was hit: ${tally.hits}`);
});

test('a target with an Evade stack is priced at 0 and spends one stack per hit', () =>
{
    const { combat, card } = fixture({ classId: 'starseer', hand: 'supernova' });
    combat.player.energy = 3;
    combat.player.stamina = 3;
    combat.player.mana = 9;
    // Evade belongs to the defender: the player's own Evade is read by the enemy's intent.
    combat.enemies[0].statuses = { evade: { stacks: 1 } };
    const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1');
    assert.equal(shown[0], 0, 'the first hit meets the Evade stack');
    assert.ok(
        shown.slice(1).some(amount => amount > 0),
        `the stack is spent, so later hits land: ${shown}`,
    );
    check(combat, card, 'e1', 'Evade');
});

test('a Broken target: the face already holds the x1.5 and the hit lands for it', () =>
{
    // Preserve this historical contract for fights saved before the status-based break ruling.
    for (const hand of ['core.strike', 'supernova'])
    {
        const classId = hand === 'supernova' ? 'starseer' : 'reaver';
        const plain = fixture({ classId, hand }), broken = fixture({ classId, hand });
        for (const row of [plain, broken])
        {
            row.combat.player.energy = 3;
            row.combat.player.stamina = 3;
            row.combat.player.mana = 9;
        }
        broken.combat.fixCoreRules.poise = {
            drain: 'prevented',
            breakRule: 'broken',
            brokenDamageMultiplier: 1.5,
        };
        assert.deepEqual(FixCoreBrokenRules(broken.combat), {
            damageMultiplier: 1.5,
            statusStacks: 0,
        });
        BreakCombatant(broken.combat, broken.combat.enemies[0], FixCoreBrokenRules(broken.combat));
        const before = faceOf(plain.combat, plain.card.instanceId, 'e1').perEnemy.get('e1')[0];
        const shown = faceOf(broken.combat, broken.card.instanceId, 'e1').perEnemy.get('e1')[0];
        assert.ok(shown > before, `${hand}: Broken is in the number (${shown} > ${before})`);
        assert.ok(check(broken.combat, broken.card, 'e1', `Broken target ${hand}`).hits >= 1);
    }
});

test('a Broken player: the intent number holds the x1.5 and the enemy then costs the player exactly that', () =>
{
    // A saved fight retains its explicit multiplier and does not acquire the newer break statuses.
    const run = () =>
    {
        const { combat } = fixture();
        const enemy = combat.enemies[0];
        Object.assign(enemy, {
            intent: {
                ...enemy.intent,
                kind: 'attack',
                moveId: 'slash',
                damage: SLASH_DAMAGE,
                hits: 1,
            },
            planDue: true,
        });
        Object.assign(combat.player, {
            block: 0,
            hp: 100,
            persistentPoise: { value: 0, max: 8 },
            statuses: {},
        });
        return combat;
    };
    const shownFor = combat => projectCombatIntent(combat, 'e1')?.projectedDamage?.max;
    const bare = run(), brokenFight = run();
    brokenFight.fixCoreRules.poise = {
        drain: 'prevented',
        breakRule: 'broken',
        brokenDamageMultiplier: 1.5,
    };
    assert.deepEqual(FixCoreBrokenRules(brokenFight), { damageMultiplier: 1.5, statusStacks: 0 });
    BreakCombatant(brokenFight, brokenFight.player, FixCoreBrokenRules(brokenFight));
    const [plainShown, brokenShown] = [shownFor(bare), shownFor(brokenFight)];
    assert.ok(
        brokenShown > plainShown,
        `the intent prices the Broken player: ${brokenShown} > ${plainShown}`,
    );
    const hp = brokenFight.player.hp;
    dispatch(brokenFight, { type: 'endTurn' });
    while (brokenFight.pendingReaction)
    {
        dispatch(brokenFight, {
            type: 'chooseReaction',
            offerId: brokenFight.pendingReaction.id,
            optionId: null,
        });
    }
    assert.equal(
        hp - brokenFight.player.hp,
        brokenShown,
        'what the Broken player loses is the number the intent showed',
    );
});

test('a current Broken target shows its two-stack break statuses and deals exactly the face number without x1.5', () =>
{
    for (const hand of ['core.strike', 'supernova'])
    {
        const { combat, card } = fixture({
            classId: hand === 'supernova' ? 'starseer' : 'reaver',
            hand,
        });
        const target = combat.enemies[0], rules = FixCoreBrokenRules(combat);
        assert.deepEqual(rules, { damageMultiplier: 1, statusStacks: 2 });
        BreakCombatant(combat, target, rules);
        for (const status of BREAK_STATUS_IDS)
        {
            assert.equal(target.statuses[status]?.stacks, 2, status);
        }
        assert.equal(target.combatStance.damageMultiplier, 1);
        const shown = faceOf(combat, card.instanceId, target.id).perEnemy.get(target.id),
            hp = target.hp;
        check(combat, card, target.id, `current Broken target ${hand}`);
        assert.equal(
            hp - target.hp,
            shown.reduce((total, hit) => total + hit, 0),
            `${hand}: the full face equals HP lost`,
        );
    }
});

test('a current Broken player shows the break statuses in its incoming intent and loses exactly that HP', () =>
{
    const { combat } = fixture(), enemy = combat.enemies[0];
    Object.assign(enemy, {
        intent: { ...enemy.intent, kind: 'attack', moveId: 'slash', damage: SLASH_DAMAGE, hits: 1 },
        planDue: true,
    });
    Object.assign(combat.player, {
        block: 0,
        hp: 100,
        persistentPoise: { value: 0, max: 8 },
        statuses: {},
    });
    const rules = FixCoreBrokenRules(combat);
    assert.deepEqual(rules, { damageMultiplier: 1, statusStacks: 2 });
    BreakCombatant(combat, combat.player, rules);
    for (const status of BREAK_STATUS_IDS)
    {
        assert.equal(combat.player.statuses[status]?.stacks, 2, status);
    }
    assert.equal(combat.player.combatStance.damageMultiplier, 1);
    const shown = projectCombatIntent(combat, enemy.id)?.projectedDamage?.max,
        hp = combat.player.hp;
    dispatch(combat, { type: 'endTurn' });
    while (combat.pendingReaction)
    {
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    assert.equal(
        hp - combat.player.hp,
        shown,
        'the actual status-based incoming loss equals the intent',
    );
});

test('a farther target that needs Advance: the face cost is the cost paid', () =>
{
    const { combat, card } = fixture({
        enemies: ['wanderingSoldier', 'wanderingSoldier', 'wanderingSoldier'],
    });
    combat.rangeState.engagements['["enemy:e3","player:player"]'] = 1;
    const near = faceOf(combat, card.instanceId, 'e1'), far = faceOf(combat, card.instanceId, 'e3');
    assert.equal(
        far.energy,
        near.energy + 1,
        'Advance is part of the face cost of the farther target',
    );
    check(combat, card, 'e3', 'Advance');
});

test('the reaction prompt states the incoming action and each option as the HP the player will lose, with its real cost', () =>
{
    // The fight is deterministic, so searching seeds for the first prompt is too.
    for (let seed = 1; seed < 80; seed++)
    {
        const c = fightFor('rogue', seed, ['wanderingSoldier']);
        for (let turn = 0; turn < 3 && !c.pendingReaction && !c.result; turn++)
        {
            const card = c.piles.hand[0];
            card.cardId = 'core.counter';
            card.upgraded = false;
            dispatch(c, { type: 'endTurn' });
        }
        const offer = c.pendingReaction;
        if (!offer)
        {
            continue;
        }
        assert.ok(Number.isFinite(offer.incomingHp), 'the prompt carries the incoming HP');
        const declinedLoss = offer.incomingHp;
        for (const option of offer.options)
        {
            assert.ok(Number.isFinite(option.incomingHp), `option ${option.id} carries its result`);
            assert.ok(option.incomingHp <= declinedLoss, 'a reaction never raises the HP lost');
            // The label names the SP the option pays, and that is what choosing it pays.
            assert.ok(
                summarizeCardOption(reg, c, option).costs.includes(`${option.staminaCost} Stamina`),
                `the label shows ${option.staminaCost} Stamina`,
            );
        }
        const option = offer.options[0];
        const hp = c.player.hp, start = c.eventLog.length;
        dispatch(c, { type: 'chooseReaction', offerId: offer.id, optionId: option.id });
        const events = c.eventLog.slice(start),
            played = events.findIndex(event => event.type === 'cardPlayed');
        assert.equal(
            sum(events.slice(0, played), 'staminaSpent'),
            option.staminaCost,
            'choosing the option pays the cost its label showed',
        );
        while (c.pendingReaction)
        {
            dispatch(c, { type: 'chooseReaction', offerId: c.pendingReaction.id, optionId: null });
        }
        assert.equal(
            hp - c.player.hp,
            option.incomingHp,
            'and the HP lost is the number the prompt showed for it',
        );
        return;
    }
    assert.fail('no reaction prompt appeared in 80 seeds');
});

// ---- W2-J (b): a later attacker's intent holds EVERY action of the enemies ahead of it, not only their first ----------------------

test('a later attacker is forecast after an earlier enemy has played all of its planned actions', () =>
{
    let checked = 0;
    for (const block of [0, 6, 10, 13, 20, 30])
    {
        const { combat } = fixture({ enemies: ['wanderingSoldier', 'wanderingSoldier'] });
        const [first, second] = combat.enemies;
        // The earlier enemy has three attacks this turn (its head and two planned follow-ups); the later one has one.
        for (const enemy of [first, second])
        {
            enemy.intent = {
                ...enemy.intent,
                kind: 'attack',
                moveId: 'slash',
                damage: SLASH_DAMAGE,
                hits: 1,
            };
            enemy.planDue = true;
            enemy.skipNextTurn = false;
        }
        first.plannedMoves = [{ moveId: 'slash', sp: 1 }, { moveId: 'slash', sp: 1 }];
        first.maxStamina = first.stamina = first.fixCoreStaminaRemaining = 12;
        combat.player.block = block;
        combat.player.hp = 100;
        combat.player.maxHp = 100;
        const shown = projectCombatIntent(combat, second.id)?.projectedDamage;
        assert.ok(
            shown && shown.min === shown.max,
            `block ${block}: the later number is exact (${JSON.stringify(shown)})`,
        );
        const start = combat.eventLog.length;
        dispatch(combat, { type: 'endTurn' });
        while (combat.pendingReaction)
        {
            dispatch(combat, {
                type: 'chooseReaction',
                offerId: combat.pendingReaction.id,
                optionId: null,
            });
        }
        const events = combat.eventLog.slice(start);
        const firstHits =
            events.filter(event => event.type === 'damageDealt' && event.sourceId === first.id)
                .length;
        let lost = 0, open = false;
        for (const event of events)
        {
            if (event.type === 'enemyMoveStarted' && event.sourceId === second.id)
            {
                open = true;
            }
            if (
                open && event.type === 'damageDealt' && event.sourceId === second.id
                && event.targetId === 'player'
            )
            {
                lost += event.hpLoss;
            }
        }
        assert.ok(
            firstHits >= 2,
            `block ${block}: the earlier enemy acted more than once (${firstHits})`,
        );
        assert.equal(
            lost,
            shown.max,
            `block ${block}: the later attacker was shown at ${shown.max} and cost ${lost}`,
        );
        checked++;
    }
    assert.equal(checked, 6);
});

// ---- W2-J (a): a card dragged over a farther enemy shows THAT enemy's number and cost before release ----------------------------------

test('a drag over a farther enemy: the ghost face (DragFaceQuote) is the cost paid and the HP lost, and leaving restores the reference', () =>
{
    for (const hand of ['core.strike', 'greatswordSunderingHew'])
    {
        const { combat, card } = fixture({
            enemies: ['wanderingSoldier', 'wanderingSoldier', 'wanderingSoldier'],
            hand,
        });
        combat.rangeState.engagements['["enemy:e3","player:player"]'] = 1;
        combat.enemies[2].block = 5; // the far enemy also holds Block, so its number differs from the reference's
        const preview = (target, id, targetId, ranks) =>
            previewCard(target, id, targetId, ranks, { rangeRoute: 'advance' });
        const quoteFor = targetId =>
            DragFaceQuote({
                preview,
                combat,
                instanceId: card.instanceId,
                targetId,
                targetName: id => id,
            });
        const reference = quoteFor(DragFaceTargetId({ legal: false }));
        const far = quoteFor(DragFaceTargetId({ legal: true, targetId: 'e3' }));
        assert.equal(
            DragFaceTargetId({ legal: false, targetId: 'e3' }),
            null,
            'a drop that is not legal prices no enemy',
        );
        assert.equal(far.preview.targetName, 'e3', 'the quote names the enemy it prices');
        assert.ok(
            far.preview.cost > reference.preview.cost,
            `${hand}: Advance is in the far enemy's face cost (${far.preview.cost} against ${reference.preview.cost})`,
        );
        const shownHits = far.preview.values.filter(row => row.op === 'damage').flatMap(row =>
            row.perTargetHitDamages?.e3 || []
        ).map(Math.floor);
        assert.ok(
            shownHits.length >= 1 && shownHits.every(amount => amount >= 0),
            `${hand}: the quote carries the hits against e3 (${shownHits})`,
        );
        const start = combat.eventLog.length, hp = combat.enemies[2].hp;
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: card.instanceId,
            targetId: 'e3',
            rangeRoute: 'advance',
        });
        while (combat.pendingReaction)
        {
            dispatch(combat, {
                type: 'chooseReaction',
                offerId: combat.pendingReaction.id,
                optionId: null,
            });
        }
        const events = combat.eventLog.slice(start),
            played = events.findIndex(event => event.type === 'cardPlayed');
        assert.equal(
            sum(events.slice(0, played), 'energySpent'),
            far.preview.cost,
            `${hand}: the energy paid is what the ghost showed`,
        );
        assert.equal(
            sum(events.slice(0, played), 'staminaSpent'),
            far.preview.staminaCost || 0,
            `${hand}: the stamina paid is what the ghost showed`,
        );
        const lost = events.filter(event =>
            event.type === 'damageDealt' && event.targetId === 'e3'
            && event.cardInstanceId === card.instanceId
        ).map(event => event.hpLoss);
        assert.deepEqual(
            lost,
            shownHits.slice(0, lost.length),
            `${hand}: each hit's HP loss is the number the ghost showed`,
        );
        assert.ok(
            hp - combat.enemies[2].hp === lost.reduce((a, b) => a + b, 0) && lost.length >= 1,
            `${hand}: the HP that left e3 is the hits shown`,
        );
    }
});

test('the ghost prices the aimed enemy without moving the fight', () =>
{
    const { combat, card } = fixture({ enemies: ['wanderingSoldier', 'wanderingSoldier'] });
    const before = JSON.stringify([
        combat.player,
        combat.enemies,
        combat.piles.hand.length,
        combat.eventLog.length,
    ]);
    const preview = (target, id, targetId, ranks) =>
        previewCard(target, id, targetId, ranks, { rangeRoute: 'advance' });
    DragFaceQuote({ preview, combat, instanceId: card.instanceId, targetId: 'e2' });
    DragFaceQuote({ preview, combat, instanceId: card.instanceId, targetId: null });
    assert.equal(
        JSON.stringify([
            combat.player,
            combat.enemies,
            combat.piles.hand.length,
            combat.eventLog.length,
        ]),
        before,
    );
});

// ---- Review fix 2: a later intent holds what earlier enemies do to the player, not only their damage ------------------------------------

test("an earlier enemy that applies Vulnerable, then attacks, is in the later enemy's number (and a planned follow-up of the same enemy too)", () =>
{
    const base = reg.enemies.get('wanderingSoldier');
    const curse = {
        ...base,
        id: 'w2rCurser',
        moves: {
            hex: {
                intent: 'debuff',
                weight: 1,
                effects: [{ op: 'applyStatus', target: 'player', status: 'vulnerable', stacks: 2 }],
            },
            slash: base.moves.slash,
        },
    };
    const custom = bindGameProfileRegistries(
        createRegistries({
            ...applyGameProfileToContent(contentBundle, profile),
            enemies: [...applyGameProfileToContent(contentBundle, profile).enemies, curse],
        }),
        profile,
    );
    for (const plan of [[], ['slash']])
    {
        const run = createRunState({
            registries: custom,
            classId: 'reaver',
            seed: 7,
            profileMeta: META,
        });
        const combat = createRunCombat({
            registries: custom,
            run,
            rng: createRng(7),
            enemyIds: ['w2rCurser', 'wanderingSoldier'],
        });
        const [first, second] = combat.enemies;
        for (const enemy of combat.enemies)
        {
            Object.assign(enemy, {
                hp: 400,
                maxHp: 400,
                statuses: {},
                planDue: true,
                skipNextTurn: false,
                maxStamina: 12,
                stamina: 12,
                fixCoreStaminaRemaining: 12,
            });
        }
        first.intent = { ...first.intent, kind: 'debuff', moveId: 'hex', damage: null, hits: 1 };
        first.plannedMoves = plan.map(moveId => ({ moveId, sp: 1 }));
        second.intent = {
            ...second.intent,
            kind: 'attack',
            moveId: 'slash',
            damage: SLASH_DAMAGE,
            hits: 1,
        };
        second.plannedMoves = [];
        combat.player.block = 0;
        combat.player.hp = 100;
        combat.player.maxHp = 100;
        combat.player.statuses = {};
        const shown = projectCombatIntent(combat, second.id)?.projectedDamage;
        assert.ok(
            shown && shown.min === shown.max,
            `plan ${plan}: exact (${JSON.stringify(shown)})`,
        );
        const start = combat.eventLog.length;
        dispatch(combat, { type: 'endTurn' });
        while (combat.pendingReaction)
        {
            dispatch(combat, {
                type: 'chooseReaction',
                offerId: combat.pendingReaction.id,
                optionId: null,
            });
        }
        const events = combat.eventLog.slice(start);
        assert.ok(
            events.some(event =>
                event.type === 'statusApplied' && event.status === 'vulnerable'
                && event.targetId === 'player'
            ),
            'the earlier enemy applied Vulnerable',
        );
        let lost = 0, open = false;
        for (const event of events)
        {
            if (event.type === 'enemyMoveStarted' && event.sourceId === second.id)
            {
                open = true;
            }
            if (
                open && event.type === 'damageDealt' && event.sourceId === second.id
                && event.targetId === 'player'
            )
            {
                lost += event.hpLoss;
            }
        }
        assert.ok(lost > 0);
        assert.equal(lost, shown.max, `plan ${plan}: shown ${shown.max}, lost ${lost}`);
    }
});

// ---- Review fix 3: the preview spends a prepared Evade charge the way the real hit does ------------------------------------------------

test('a target holding one Evade stack AND a prepared Evade charge: one evaded hit spends both, in the preview as in the play', () =>
{
    const { combat, card } = fixture({ hand: 'base.multi-hit' });
    combat.enemies[0].statuses = { evade: { stacks: 1 } };
    combat.enemies[0].combatEvade = { charges: 1, bonus: 0 };
    const shown = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1');
    assert.equal(shown[0], 0, 'the first hit is evaded');
    assert.ok(
        shown.slice(1).every(amount => amount > 0),
        `the stack and the charge went together, so every later hit lands: ${shown}`,
    );
    const tally = check(combat, card, 'e1', 'Evade stack + prepared charge');
    assert.ok(tally.hits >= 2);
    assert.equal(combat.enemies[0].combatEvade.charges, 0);
    assert.equal(combat.enemies[0].statuses.evade?.stacks || 0, 0);
});

// ---- Review fix 6: an enemy Smash into Block (Elite Wyrm Aspirant, tailSlam) ------------------------------------------------------------
// Reproduced at model level: the number on the intent IS the HP the move's first hit costs, at every Block and with or without a defensive
// stance. What the player saw as "0 shown, 22 lost" is the Elite's SECOND tailSlam (it plays two this turn): the first one spends the Block,
// the follow-up is a new action with its own number, shown when it begins. So the case asserts the shown number per action.

test('an enemy Smash into Block: the intent number equals the HP lost by that action, at Block 0, 10 and 32, in and out of Defend stance', () =>
{
    const mk = () =>
    {
        const run = createRunState({
            registries: reg,
            classId: 'reaver',
            seed: 1,
            profileMeta: META,
        });
        const combat = createRunCombat({
            registries: reg,
            run,
            rng: createRng(1),
            enemyIds: ['wyrmAspirant'],
        });
        combat.player.hp = combat.player.maxHp = 500;
        dispatch(combat, { type: 'endTurn' });
        while (combat.pendingReaction)
        {
            dispatch(combat, {
                type: 'chooseReaction',
                offerId: combat.pendingReaction.id,
                optionId: null,
            });
        }
        combat.player.hp = combat.player.maxHp = 500;
        return combat;
    };
    let checked = 0, twoActions = false;
    for (const stance of [false, true])
    {
        for (const block of [0, 10, 32])
        {
            const combat = mk();
            const enemy = combat.enemies[0];
            assert.equal(enemy.intent?.moveId, 'tailSlam', 'the fixture turn plays tailSlam');
            combat.player.block = block;
            if (stance)
            {
                combat.player.combatStance = { maneuver: 'defend', camp: 'physical', id: 'defend' };
            }
            const shown = projectCombatIntent(combat, enemy.id)?.projectedDamage;
            assert.ok(shown && shown.min === shown.max, `exact at block ${block}`);
            const start = combat.eventLog.length;
            dispatch(combat, { type: 'endTurn' });
            while (combat.pendingReaction)
            {
                dispatch(combat, {
                    type: 'chooseReaction',
                    offerId: combat.pendingReaction.id,
                    optionId: null,
                });
            }
            const events = combat.eventLog.slice(start);
            const starts = events.filter(event => event.type === 'enemyMoveStarted').length;
            twoActions ||= starts > 1;
            const first = events.find(event =>
                event.type === 'damageDealt' && event.targetId === 'player'
            );
            assert.equal(
                first.hpLoss,
                shown.max,
                `${
                    stance
                        ? 'Defend'
                        : 'no stance'
                }, Block ${block}: shown ${shown.max}, first action lost ${first.hpLoss}`,
            );
            checked++;
        }
    }
    assert.equal(checked, 6);
    assert.ok(twoActions, 'the Elite plays a second tailSlam, whose number belongs to that action');
});

// ---- Review fix 7: a player attack that took no HP always has a visible cause (gildedKnight) --------------------------------------------
// A held Guard can absorb the whole attack. The resolution's damageDealt receipt must show how it was stopped.

test('gildedKnight: every stopped player hit emits a receipt that reads Blocked or another shown word', () =>
{
    let zeroHpPlays = 0;
    for (const classId of CLASSES)
    {
        const cards = reg.cards.all().filter(card =>
            card.class === classId && card.type === 'attack' && !card.id.startsWith('progression-')
        );
        for (const card of cards)
        {
            const run = createRunState({ registries: reg, classId, seed: 3, profileMeta: META });
            const combat = createRunCombat({
                registries: reg,
                run,
                rng: createRng(3),
                enemyIds: ['gildedKnight'],
            });
            const enemy = combat.enemies[0];
            Object.assign(combat.piles.hand[0], { cardId: card.id, upgraded: false });
            combat.player.energy = combat.player.stamina = combat.player.mana = 9;
            // The Knight's opening reaction alone no longer absorbs the retuned attacks.
            enemy.block = 12; // A held guard lets the fixture exercise the zero-HP floater path.
            const hp = enemy.hp, start = combat.eventLog.length;
            try
            {
                dispatch(combat, {
                    type: 'playCard',
                    cardInstanceId: combat.piles.hand[0].instanceId,
                    targetId: enemy.id,
                });
            }
            catch
            {
                continue;
            } // an unaffordable or illegal play is refused, not resolved
            while (combat.pendingReaction)
            {
                dispatch(combat, {
                    type: 'chooseReaction',
                    offerId: combat.pendingReaction.id,
                    optionId: null,
                });
            }
            if (enemy.hp !== hp || !enemy.alive)
            {
                continue;
            }
            const events = combat.eventLog.slice(start);
            const mine = events.filter(event =>
                event.type === 'damageDealt' && event.sourceId === 'player'
                && event.targetId === enemy.id
            );
            for (const event of mine)
            {
                assert.equal(event.hpLoss, 0);
                // An authored zero-sized hit never reached a defense layer.
                if (event.damageReceipt?.hits.every(hit => hit.incoming === 0) && !event.evaded)
                {
                    assert.equal(
                        outcomeKindForEvent(event),
                        null,
                        'zero incoming damage has no mitigation word',
                    );
                    continue;
                }
                zeroHpPlays++;
                assert.ok(
                    floaterWordShown(outcomeKindForEvent(event)),
                    `${classId} ${card.id}: the hit that took no HP has no word (${
                        outcomeKindForEvent(event)
                    })`,
                );
            }
        }
    }
    assert.ok(zeroHpPlays > 0, 'the Knight absorbed at least one play');
});

// ---- Review fix 8: a killing blow floats the HP lost, not the overkill -----------------------------------------------------------------

test('a killing blow floats the HP the target had left, while the face keeps the full hit', () =>
{
    const { combat, card } = fixture({ hand: 'core.strike' });
    const enemy = combat.enemies[0];
    enemy.hp = 3;
    enemy.maxHp = 400;
    const face = faceOf(combat, card.instanceId, 'e1').perEnemy.get('e1');
    assert.ok(face[0] > 3, `the face keeps the full hit (${face[0]})`);
    const start = combat.eventLog.length;
    dispatch(combat, { type: 'playCard', cardInstanceId: card.instanceId, targetId: 'e1' });
    const hit = combat.eventLog.slice(start).find(event =>
        event.type === 'damageDealt' && event.targetId === 'e1'
    );
    assert.ok(hit.hpLoss > 3, 'the hit overkills');
    assert.equal(hit.hpRemoved, 3);
    assert.equal(guardHitFloatParts(hit, 0).damage.text, '-3', 'the floater is the 3 HP lost');
    assert.equal(enemy.alive, false);
});

// ---- Review fix 5: the gaps in this file ---------------------------------------------------------------------------------------------
// Covered here: the prompt's top-level number against a skipped prompt (playFight, above: `tally.skipped`), a Counter card from hand, a
// play an enemy reaction answers, an X-cost card, a stance-discounted card. NOT covered, with the reason: an upcast card, because the shipped
// Core profile switches spell ranks off (resolveCombatCard throws), so no Core play can carry ranks.
//
// Rule for a play an enemy reaction answers (written for SPEC): the card face states the hit as if no enemy reaction answered it; the reaction
// can only add Block or Poise to the target first, so the HP the play takes is never MORE than the face, and the reaction's own receipts
// (combatEnemyReactionStacked, its move and its Block gain) are in the log before the card's hit.

test('a play an enemy reaction answers: the face is the pre-reaction hit, the HP taken is never more, and the reaction is in the log first', () =>
{
    let answered = 0;
    for (const classId of CLASSES)
    {
        const cards = reg.cards.all().filter(card =>
            card.class === classId && card.type === 'attack' && !card.id.startsWith('progression-')
        );
        for (const card of cards)
        {
            const run = createRunState({ registries: reg, classId, seed: 3, profileMeta: META });
            const combat = createRunCombat({
                registries: reg,
                run,
                rng: createRng(3),
                enemyIds: ['gildedKnight'],
            });
            const enemy = combat.enemies[0];
            Object.assign(combat.piles.hand[0], { cardId: card.id, upgraded: false });
            combat.player.energy = combat.player.stamina = combat.player.mana = 9;
            let face;
            try
            {
                face = faceOf(combat, combat.piles.hand[0].instanceId, enemy.id);
            }
            catch
            {
                continue;
            }
            const start = combat.eventLog.length,
                playedInstanceId = combat.piles.hand[0].instanceId;
            try
            {
                dispatch(combat, {
                    type: 'playCard',
                    cardInstanceId: combat.piles.hand[0].instanceId,
                    targetId: enemy.id,
                });
            }
            catch
            {
                continue;
            }
            while (combat.pendingReaction)
            {
                dispatch(combat, {
                    type: 'chooseReaction',
                    offerId: combat.pendingReaction.id,
                    optionId: null,
                });
            }
            const events = combat.eventLog.slice(start);
            const stacked = events.findIndex(event => event.type === 'combatEnemyReactionStacked');
            if (stacked < 0)
            {
                continue;
            }
            answered++;
            const faceTotal = (face.perEnemy.get(enemy.id) || []).reduce((n, v) => n + v, 0);
            const firstHit = events.findIndex(event =>
                event.type === 'damageDealt' && event.sourceId === 'player'
            );
            assert.ok(
                firstHit < 0 || stacked < firstHit,
                `${card.id}: the reaction comes before the card's hit`,
            );
            // Heavy armour's Thorns can answer the enemy reaction before this card hits; that passive return is not this card's face.
            const primaryLoss = events.filter(event =>
                event.type === 'damageDealt' && event.sourceId === 'player'
                && event.targetId === enemy.id && event.cardInstanceId === playedInstanceId
            ).reduce((sum, event) => sum + event.hpLoss, 0);
            assert.ok(
                primaryLoss <= faceTotal || !enemy.alive,
                `${card.id}: the primary hit HP (${primaryLoss}) is not more than the pre-reaction face (${faceTotal})`,
            );
        }
    }
    assert.ok(answered > 0, 'the Knight answered at least one play');
});

test('a Counter card from hand: the face cost is the cost paid, and its return hits for the number its face carried', () =>
{
    const { combat, card } = fixture({ classId: 'rogue', hand: 'core.counter' });
    const enemy = combat.enemies[0];
    // The enemy's attack is revealed before the Counter is played, so the face states the return computed from it (SPEC 17).
    const slash = expandedEnemyMove(
        enemy,
        reg.enemies.get(enemy.enemyId).moves.slash,
        'slash',
        combat,
    );
    enemy.intent = {
        ...enemy.intent,
        kind: 'attack',
        moveId: 'slash',
        damage: 8,
        hits: 1,
        combatProfile: enemyMoveCarrier(enemy, slash, 'slash', combat).combatProfile,
    };
    enemy.planDue = true;
    enemy.plannedMoves = [];
    const face = faceOf(combat, card.instanceId, 'e1'); // the face is priced against the enemy the Counter will answer
    const tally = check(combat, card, combat.player.id, 'Counter card');
    assert.equal(tally.costs, 1);
    const carried = face.preview.values.find(row => row.op === 'damage')?.hitDamages?.[0];
    const hp = enemy.hp, start = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });
    while (combat.pendingReaction)
    {
        dispatch(combat, {
            type: 'chooseReaction',
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
    const events = combat.eventLog.slice(start);
    assert.ok(
        events.some(event => event.type === 'combatCounterTriggered'),
        'the Counter answered the attack',
    );
    assert.equal(hp - enemy.hp, carried, 'the Counter return took the HP its face carried');
});

test('an X-cost card: the face says X and the play pays everything the player holds; a stance discount on the face is the discount paid', () =>
{
    for (const stamina of [2, 5])
    {
        const { combat, card } = fixture({ classId: 'starseer', hand: 'supernova' });
        combat.player.energy = stamina;
        combat.player.stamina = stamina;
        combat.player.mana = 9;
        const face = faceOf(combat, card.instanceId, 'e1');
        assert.equal(face.preview.costIsX, true);
        const start = combat.eventLog.length;
        dispatch(combat, {
            type: 'playCard',
            cardInstanceId: card.instanceId,
            targetId: 'e1',
            rangeRoute: 'advance',
        });
        const events = combat.eventLog.slice(start);
        assert.equal(sum(events, 'staminaSpent'), stamina, `X pays all ${stamina} Stamina held`);
    }
    // A second card of the stance the first one entered is cheaper on the face by exactly what it is cheaper to play.
    const { combat } = fixture({ hand: 'core.strike' });
    const [first, second] = combat.piles.hand;
    second.cardId = 'core.strike';
    second.upgraded = false;
    const t1 = check(combat, first, 'e1', 'stance first');
    const faceSecond = faceOf(combat, second.instanceId, 'e1');
    const t2 = check(combat, second, 'e1', 'stance second');
    assert.ok(t1.costs === 1 && t2.costs === 1);
    assert.ok(
        faceSecond.stamina <= 1,
        `the second Strike in the same stance is priced at ${faceSecond.stamina}`,
    );
});

test('an upcast card cannot be played in the shipped Core profile (spell ranks are off), so no upcast face exists to compare', () =>
{
    const { combat } = fixture({ classId: 'starseer', hand: 'starSpark' });
    assert.throws(
        () => previewCard(combat, combat.piles.hand[0].instanceId, 'e1', 1),
        /Spell ranks are disabled/,
    );
});

// Owner, 2026-11-14: the hand FACE is the attacker-side figure (the same whichever enemy is aimed); the QUOTE (perTarget, TargetQuoteHits) is the HP lost.
test('the face is the same for every aimed enemy while each quote is the HP that enemy loses', async () =>
{
    const { TargetQuoteHits } = await import('../src/ui/models/TargetQuoteModel.js');
    const { combat, card } = fixture({
        enemies: ['wanderingSoldier', 'wanderingSoldier', 'wanderingSoldier'],
    });
    combat.enemies[1].block = 5;
    combat.enemies[2].persistentPoise = { value: 8, max: 20 };
    const faces = ['e1', 'e2', 'e3', undefined].map(id =>
        faceOf(combat, card.instanceId, id).preview.values.find(row => row.op === 'damage')
            .faceValue
    );
    assert.equal(new Set(faces).size, 1, `one face whatever is aimed: ${faces}`);
    const quotes = ['e1', 'e2', 'e3'].map(id =>
        TargetQuoteHits(faceOf(combat, card.instanceId, id).preview, id)[0]
    );
    assert.ok(new Set(quotes).size > 1, `the quotes differ: ${quotes}`);
    assert.deepEqual(
        quotes,
        ['e1', 'e2', 'e3'].map(id => faceOf(combat, card.instanceId, id).perEnemy.get(id)[0]),
    );
});
