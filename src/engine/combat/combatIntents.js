// src/engine/combat/combatIntents.js — enemy intents: roll, show, re-plan and preview.

import { enemyBehavior } from '../../config/battleTuning.js';
import { ENEMY_MODULE } from '../../model/simpleCombatFlags.js';
import { stanceOf } from '../../model/stanceRules.js';
import { previewEnemyAction } from '../enemyActionPreview.js';
import { core2ActionPolicyEnabled } from '../../model/core2ActionPolicy.js';
import { BandsEnemyBackAtPhase } from '../bandRows.js';
import {
    actorRangeKey,
    engagementBand,
    rangeBand,
    bandCap,
} from '../../model/combatEngagement.js';
import { EnemyDefinitionOf } from '../../model/enemyMoveSet.js';
import { configuredModule } from '../gameProfileCombat.js';
import * as Control from '../combatStatusControl.js';
import {
    enemyMoveCarrier,
    expandedEnemyMove,
    primeEnemyCounter,
} from '../combatCardTactics.js';
import { clearCombatCounter } from '../combatMatchups.js';
import { previewDamageHits } from '../combatDamagePreview.js';
import {
    hiddenIntentChance,
    concealIntent,
    combatIntentStance,
} from '../../model/combatIntentVisibility.js';
import { rollEnemyKnowledge, knowledgeIntentProjection } from '../enemyKnowledge.js';
import { proposalIntentRevealUntil } from '../../model/proposalIntentReveal.js';
import * as Rounds from '../combatRoundsAdapter.js';
import { ApplyPendingLoss } from '../brokenRule.js';
import { findEntity } from '../triggers.js';
import * as S from '../../framework/statusSemantics.js';
import * as IntentProjection from '../enemyIntentProjection.js';
import { DrainQueue as drainQueue, BuildIntent as buildIntent } from './combatQueue.js';


// ---------------------------------------------------------------------------
// Enemy move selection — weighted state machine + maxConsecutive (SPEC §4.6)
// ---------------------------------------------------------------------------

function rollIntents(combat, isFirstTurn = false)
{
    // Normal combat (SPEC §4.6, owner 2026-10-12): every enemy plans its pool of SP with the same weighted pick. The head
    // is this turn's first intent; the rest play in order during the enemy phase, each revealed as it plays.
    for (const enemy of combat.enemies)
    {
        delete enemy.actorIntentRevealed;
        if (!enemy.alive)
        {
            continue;
        }
        if (enemy.pendingMove)
        {
            // Broken in its own turn (Wave 3): the held charge is its lost next action and is cancelled with its charge.
            ApplyPendingLoss(combat, enemy);
            if (!enemy.pendingMove)
            {
                continue;
            }
            // A committed delayed move stays telegraphed until it resolves.
            if (enemy.intent)
            {
                enemy.intent = { ...enemy.intent, pending: true };
            }
            continue;
        }
        if (enemy.skipNextTurn || S.getFlag(combat, enemy, 'skipTurn'))
        {
            enemy.intent = { kind: 'staggered', moveId: null };
            continue;
        }
        const def = EnemyDefinitionOf(combat.registries, enemy);
        // The head of the plan, whose picks were recorded when planned (the pool plays all of it).
        const moveId = Rounds.takePlannedMove(combat, enemy, def, {
            isFirstTurn,
            pick: (e, d, maxSp, pricing = combat) => weightedMovePick(pricing, e, d, maxSp),
        });
        if (moveId == null)
        {
            enemy.intent = { kind: 'unknown', moveId: null };
            ApplyPendingLoss(combat, enemy);
            continue;
        }
        presentIntent(combat, enemy, def, moveId);
        if (enemy.headApproachFor && enemy.intent?.moveId === moveId)
        {
            enemy.intent.approachFor = enemy.headApproachFor;
        }
        // The pool's planned moves play after the head in the enemy phase (enemyPhase), so the plan is due this turn.
        enemy.planDue = true;
        // An enemy Broken in its own turn loses the head of this plan (Wave 3): its intent reads Broken, the rest of the plan stays.
        ApplyPendingLoss(combat, enemy);
        drainQueue(combat);
    }
}

// Core 2 commitment (SPEC §4.6, owner 2026-11-02): the plan rolled at the start of the player's turn is what the enemy
// plays. What the player does can still make part of it impossible (a Poise break or a weakness takes the enemy's SP, a
// range change adds an Advance surcharge), so after each player action the committed plan is re-quoted and trimmed,
// and the shown intent follows at once instead of the enemy refusing or swapping the move silently at act time.
// Nothing is re-picked: dropped moves leave the plan (and movesHistory), and no enemyAI roll is drawn.
function revalidateEnemyPlans(combat)
{
    if (combat.phase !== 'player' || !core2ActionPolicyEnabled(combat))
    {
        return;
    }
    for (const enemy of combat.enemies)
    {
        const head = enemy.intent;
        if (
            !enemy.alive || !enemy.planDue || enemy.pendingMove || enemy.skipNextTurn
            || !head?.moveId || head.resolved
        )
        {
            continue;
        }
        const def = EnemyDefinitionOf(combat.registries, enemy);
        const before = [{
            moveId: head.moveId,
            ...(head.approachFor ? { approachFor: head.approachFor } : {}),
        }, ...(enemy.plannedMoves ?? [])];
        const kept = Rounds.trimEnemyPlan(enemy, def, before, { combat, projectBands: true });
        const ids = rows => rows.map(row => row.moveId).join(',');
        if (ids(kept) === ids(before))
        {
            enemy.plannedMoves = kept.slice(1);
            if (enemy.intent && kept[0])
            {
                if (kept[0].approachFor)
                {
                    enemy.intent.approachFor = kept[0].approachFor;
                }
                else
                {
                    delete enemy.intent.approachFor;
                }
            }
            continue;
        }
        // The plan is the tail of movesHistory (each pick was recorded when made): rewrite it so maxConsecutive sees what will play.
        const history = enemy.movesHistory, start = history.length - before.length;
        if (start >= 0 && ids(before) === history.slice(start).join(','))
        {
            history.splice(start, before.length, ...kept.map(row => row.moveId));
        }
        enemy.plannedMoves = kept.slice(1);
        if (kept[0]?.moveId === head.moveId)
        {
            continue;
        }
        delete enemy.actorIntentRevealed;
        if (!kept.length)
        {
            clearCombatCounter(enemy);
            delete enemy.intentRevealed;
            enemy.intent = { kind: 'unknown', moveId: null };
            enemy.planDue = false;
            continue;
        }
        if (kept.bandFlip)
        {
            reshowIntent(combat, enemy, def, kept[0]);
        }
        else
        {
            presentIntent(combat, enemy, def, kept[0].moveId);
        }
        drainQueue(combat);
    }
}

// Shows a move again with no roll (rows, W25-BANDS): a back-row enemy's attack and its step forward trade places when the player's Advance
// changes, and the visibility already rolled for this turn's intent stands. Nothing is drawn from the fight's rng.
function reshowIntent(combat, enemy, def, entry)
{
    clearCombatCounter(enemy);
    enemy.intent = {
        ...buildIntent(def.moves[entry.moveId], entry.moveId, enemy, combat),
        ...(entry.approachFor ? { approachFor: entry.approachFor } : {}),
    };
    primeEnemyCounter(combat, enemy, def.moves[entry.moveId], entry.moveId);
}

// Shows a move as the enemy's intent: its box, stance, visibility roll and counter priming. The head of a turn and
// each follow-up that plays both go through here, so a revealed follow-up reads like the first move.
function presentIntent(combat, enemy, def, moveId)
{
    clearCombatCounter(enemy);
    enemy.intent = buildIntent(def.moves[moveId], moveId, enemy, combat);
    if (combat.enemyKnowledge)
    {
        rollEnemyKnowledge(combat, enemy, { charging: !!def.moves[moveId].delay });
        delete enemy.intentRevealed;
    }
    else if (enemy.intent.combatProfile.camp)
    {
        // A configured profile whose intent module reads `exact` (the Core preview route, owner, 2026-10-18) shows every
        // intent and skips the hidden-intent roll. `enemyIntentVisibility` is its own rng stream, so not drawing it moves
        // no other roll. The profile is frozen into the fight and its save, so a saved fight keeps this rule.
        enemy.intentRevealed = configuredModule(combat, 'intent')?.reads === 'exact'
            ? true
            : combat.rng.float('enemyIntentVisibility')
                >= hiddenIntentChance(combat.attributes || {}, combat.combatIntentRules || {});
    }
    else
    {
        delete enemy.intentRevealed;
    }
    primeEnemyCounter(combat, enemy, def.moves[moveId], moveId);
}

// The weighted pick (SPEC §4.6). `maxSp` is the SP left in the enemy's pool: a move that costs more is not picked
// (owner decision, 2026-10-12). Infinity offers every move (the minimum-one fallback).
// Reaction moves (docs/combat-card-traits-contract.md, "Enemy reactions") are never rolled: they are dropped before any
// weighting, maxConsecutive or pattern indexing.
function moveWeight(move, combat, enemy, ai)
{
    const rules = enemyBehavior;
    const base = rules.useRetreatWeight ? move.retreatWeight ?? move.weight : move.weight;
    if (!rules.situationalWeights || !ai)
    {
        return base;
    }

    const maneuver = stanceOf(move, enemy, combat)?.maneuver;
    const low = enemy.hp <= enemy.maxHp * ai.lowHpThreshold;
    let weight = base;
    if (low && (move.block != null || maneuver === rules.defendManeuver))
    {
        weight *= ai.lowHpDefendBias ?? 1;
    }
    if (low && move.effects?.some(effect => effect.op === rules.healOperation))
    {
        weight *= ai.lowHpHealBias ?? 1;
    }
    if (combat.player?.block > 0 && maneuver === rules.smashManeuver)
    {
        weight *= ai.smashIntoBlockBias ?? 1;
    }
    return weight;
}

function weightedMovePick(combat, enemy, def, maxSp = Infinity)
{
    const policy = core2ActionPolicyEnabled(combat);
    const closingId = def.rangeClosingMove, closing = def.moves[closingId];
    const canClose = policy && !closing?.reaction
        && (!closing?.locked || enemy.unlockedMoves.includes(closingId))
        && closing?.effects?.some(effect => effect.op === 'moveEngagement')
        && Rounds.enemyMoveQuote(closing, { enemy, moveId: closingId, combat }).totalSp <= maxSp;
    const replacements = new Map(), rowIds = new Set();
    // A retreat (a move with its own retreatWeight) is offered only while the fight is closer than the enemy
    // prefers; maxConsecutive keeps it from repeating back to back, so the player is not chased out of reach forever.
    const liveRangeState = combat.liveRangeState ?? combat.rangeState;
    const atCap = Boolean(liveRangeState?.policy.enabled)
        && engagementBand(
            liveRangeState,
            actorRangeKey(combat, enemy),
            actorRangeKey(combat, combat.player),
        ) >= bandCap(liveRangeState.policy);
    const wantsDistance = policy && combat.rangeState?.policy.enabled
        && !atCap
        && def.startingRange !== undefined
        && engagementBand(
            combat.rangeState,
            actorRangeKey(combat, enemy),
            actorRangeKey(combat, combat.player),
        ) < Math.min(rangeBand(def.startingRange), bandCap(combat.rangeState.policy));
    const ai = configuredModule(combat, ENEMY_MODULE)?.ai;
    const retreat = enemyBehavior.allowRetreat && policy && combat.rangeState?.policy.enabled
        && !atCap && (!enemyBehavior.preferRetreatOnlyWhenCrowded || wantsDistance);
    const entries = Object.entries(def.moves).filter(
        ([id, mv]) =>
        {
            if (mv.retreatWeight != null && !retreat)
            {
                return false;
            }
            if (mv.reaction || (mv.locked && !enemy.unlockedMoves.includes(id)))
            {
                return false;
            }
            if (!policy)
            {
                return Rounds.enemyMoveSp(mv, { enemy, moveId: id, combat }) <= maxSp;
            }
            const quote = Rounds.enemyMoveQuote(mv, { enemy, moveId: id, combat });
            // Rows (W25-BANDS): from the back row a move that needs an Advance is planned as the step forward ("Approaching").
            if (
                canClose && quote.advanceSp > 0 && id !== closingId
                && BandsEnemyBackAtPhase(combat, enemy) && quote.totalSp <= maxSp
            )
            {
                replacements.set(id, closingId);
                rowIds.add(id);
                return true;
            } // only an affordable attack hides behind the step: the stored approachFor attack must fit the pool when it returns
            if (quote.totalSp <= maxSp)
            {
                return true;
            }
            // Preserve the authored attack choice when only its approach is too
            // expensive. Commit its owned, affordable closing move in the forecast,
            // rather than filtering the attack before AI weighting can choose it.
            if (canClose && quote.sp <= maxSp && quote.advanceSp > 0)
            {
                replacements.set(id, closingId);
                return true;
            }
            return false;
        },
    );
    if (entries.length === 0)
    {
        return null;
    }

    const eligible = entries.filter(([id, mv]) =>
    {
        if (ai?.respectMaxConsecutive === false || mv.maxConsecutive == null)
        {
            return true;
        }
        // Count the consecutive run of `id` at the tail of movesHistory.
        let run = 0;
        for (let i = enemy.movesHistory.length - 1; i >= 0; i--)
        {
            if (enemy.movesHistory[i] === id)
            {
                run++;
            }
            else
            {
                break;
            }
        }
        return run < mv.maxConsecutive;
    });
    if (!eligible.length && !enemyBehavior.fallbackWhenAllMovesRepeat)
    {
        return null;
    }
    const pool = eligible.length > 0 ? eligible : entries;

    const weightOf = move => moveWeight(move, combat, enemy, ai);
    const total = pool.reduce((acc, [, mv]) => acc + weightOf(mv), 0);
    const settle = id =>
    {
        const to = replacements.get(id) ?? id;
        enemy.approachFor = rowIds.has(id) ? id : undefined;
        return to;
    };
    if (total <= 0)
    {
        return settle(pool[0][0]);
    }
    let r = combat.rng.float('enemyAI') * total;
    for (const [id, mv] of pool)
    {
        r -= weightOf(mv);
        if (r < 0)
        {
            return settle(id);
        }
    }
    return settle(pool[pool.length - 1][0]);
}

// A staggered (skip flag or Staggered intent's flag) or Control-locked enemy acts no further this turn or round.
function enemyHalted(combat, enemy)
{
    return Boolean(
        enemy.skipNextTurn || S.getFlag(combat, enemy, 'skipTurn')
            || Control.controlRestrictions(combat, enemy).locked,
    );
}

// The observer's read of the enemy's CURRENT intent: the one gate previewIntent and the follow-up trace share, so the
// UI never re-rolls or guesses a move's visibility. `concealed` is true when the exact move stays hidden.
function intentReadGate(combat, enemy)
{
    const intent = enemy.intent || { kind: 'unknown', moveId: null };
    const knowledge = knowledgeIntentProjection(combat, enemy);
    const proposalRead =
        proposalIntentRevealUntil(enemy, combat.playerKey || 'player', combat.turn, {
            legacySolo: !(combat.players instanceof Map),
        }) !== null;
    if (!proposalRead && knowledge && !knowledge.exact)
    {
        return { knowledge, proposalRead, concealed: true };
    }
    const revealed = proposalRead || enemy.actorIntentRevealed
        || (enemy.intentReads
            ? enemy.intentReads[combat.playerKey] === true
            : enemy.intentRevealed !== false);
    return {
        knowledge,
        proposalRead,
        concealed: !knowledge && !revealed && !!intent.combatProfile?.camp
            && intent.kind !== 'staggered',
    };
}

// The observer's own Perception result for the enemy's current move, WITHOUT a Read Intent reveal: a reveal lifts only
// the move it names, so the follow-up trace must not inherit it (SPEC §4.6a).
function perceptionRead(combat, enemy)
{
    const intent = enemy.intent || {};
    if (combat.enemyKnowledge)
    {
        return enemy.knowledgeAction?.reads?.[combat.playerKey || 'player']?.visibility === 'exact';
    }
    if (!intent.combatProfile?.camp)
    {
        return true;
    }
    return enemy.intentReads
        ? enemy.intentReads[combat.playerKey] === true
        : enemy.intentRevealed !== false;
}

/**
 * previewIntent(combat, enemyInstanceId) → live intent for the UI (SPEC §4.6):
 * { kind, moveId, damage, hits, hitDamages, totalDamage, block, delayed, pending }
 * Attack numbers include the enemy's attack modifiers and the player's
 * damage-taken modifiers, recomputed live through the same §4.2 math.
 */
function previewIntent(combat, enemyInstanceId)
{
    const enemy = findEntity(combat, enemyInstanceId);
    if (!enemy || enemy.kind !== 'enemy')
    {
        throw new Error(`Unknown enemy instance '${enemyInstanceId}'`);
    }
    const intent = enemy.intent || { kind: 'unknown', moveId: null };
    const profile = intent.combatProfile || {};
    // Owner, 2026-11-14: an enemy whose whole plan a Poise break cancelled reads Staggered (no number), never "?". Presentation only: the stored
    // intent, the events and the saved state are unchanged.
    if (enemy.alive && enemy.combatStance?.staggered && !intent.moveId && intent.kind === 'unknown')
    {
        return {
            kind: 'staggered',
            moveId: null,
            revealed: true,
            hidden: false,
            label: 'Staggered',
        };
    }
    const { knowledge, proposalRead, concealed } = intentReadGate(combat, enemy);
    if (!proposalRead && knowledge && !knowledge.exact)
    {
        return knowledge.intent;
    }
    if (concealed)
    {
        return concealIntent(intent, profile);
    }
    if (intent.resolved)
    {
        return { kind: 'unknown', moveId: null, revealed: true, hidden: false };
    }
    const out = {
        ...intent,
        ...previewEnemyAction(combat, enemy, intent.moveId),
        profile,
        stance: combatIntentStance(intent, profile),
        revealed: true,
        hidden: false,
    };
    // The armed payload is public only after this observer's read gate. This is
    // base counter damage, matching the inspector's prepared reaction value.
    if (out.stance === 'countering')
    {
        const counter = enemy.combatCounter;
        out.counterDamage = counter?.payload?.hp ?? counter?.damage ?? 0;
        out.counterPoiseDamage = counter?.payload?.poise ?? counter?.poiseDamage ?? 0;
    }
    if (intent.damage != null)
    {
        const move = expandedEnemyMove(
            enemy,
            EnemyDefinitionOf(combat.registries, enemy).moves[intent.moveId],
            intent.moveId,
            combat,
        );
        const effect = move?.effects?.find(e => e.op === 'damage');
        const carrier = {
            ...enemyMoveCarrier(enemy, move || {}, intent.moveId, combat),
            damageSchool: effect?.damageSchool || move?.damageSchool,
        };
        Object.assign(
            out,
            previewDamageHits(
                combat,
                enemy,
                combat.player,
                intent.damage,
                carrier.tags,
                carrier,
                intent.hits != null ? intent.hits : 1,
                IntentProjection.enemyIntentDamageState(combat, enemy, carrier, intent.damage),
            ),
        );
    }
    out.pending = !!enemy.pendingMove;
    if (knowledge)
    {
        out.actionSerial = knowledge.actionSerial || enemy.knowledgeAction?.serial || 0;
        out.knowledgeRead = 'exact';
        out.label = intent.kind === 'staggered' ? 'Staggered' : enemy.knowledgeAction?.category;
    }
    return out;
}

export const RollIntents = rollIntents;
export const RevalidateEnemyPlans = revalidateEnemyPlans;
export const PresentIntent = presentIntent;
export const EnemyHalted = enemyHalted;
export const PerceptionRead = perceptionRead;
export const PreviewIntent = previewIntent;
