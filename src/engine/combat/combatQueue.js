// src/engine/combat/combatQueue.js — the action queue: drain, end check, intents built from moves.

import { EnemyDefinitionOf } from '../../model/enemyMoveSet.js';
import { scaleOwnElementActions } from '../elementRules.js';
import { hasCardChoice } from '../cardZones.js';
import { stanceOf } from '../../model/stanceRules.js';
import {
    enemyMoveCarrier,
    expandedEnemyMove,
    primeEnemyCounter,
    enemyCounterDefensePrimed,
} from '../combatCardTactics.js';
import * as A from '../actions.js';
import { RestoreLiveStats } from '../liveStats.js';
import * as Causes from '../causeTracking.js';
import * as Reactions from '../combatReactions.js';
import { ClearFlux } from '../elementFlux.js';
import { enemyMoveDamage } from '../../model/state.js';


const QUEUE_GUARD = 10000;

// ---------------------------------------------------------------------------
// Queue draining + end check (SPEC §3.9: queue drains fully before control
// returns to the UI)
// ---------------------------------------------------------------------------

// Owner 2026-11-13: an enemy whose Counter or Defend stance a Sweep or Smash broke during the player's turn loses that move.
// The intent drops at once (enemyMoveUnavailable, resource 'stance'), its next planned follow-up becomes the intent, and
// with none the enemy has no move (kind 'idle'). Nothing is picked: no enemyAI draw and no new roll.
function settleBrokenEnemyStances(combat)
{
    for (const enemy of combat.enemies || [])
    {
        const from = enemy.stanceBrokenFrom;
        if (!from)
        {
            continue;
        }
        delete enemy.stanceBrokenFrom;
        const moveId = enemy.intent?.moveId;
        if (
            combat.phase !== 'player' || !enemy.alive || enemy.pendingMove || !moveId
            || enemy.intent.resolved
        )
        {
            continue;
        }
        const def = EnemyDefinitionOf(combat.registries, enemy);
        if (stanceOf({ ...def.moves[moveId], enemyId: enemy.enemyId, moveId })?.maneuver !== from)
        {
            continue;
        }
        combat.emit('enemyMoveUnavailable', {
            sourceId: enemy.id,
            moveId,
            resource: 'stance',
            reason: 'stanceBroken',
            from,
        });
        const next = enemy.plannedMoves?.shift();
        if (next)
        {
            enemy.intent = buildIntent(def.moves[next.moveId], next.moveId, enemy, combat);
            primeEnemyCounter(combat, enemy, def.moves[next.moveId], next.moveId);
        }
        else
        {
            enemy.intent = {
                kind: 'idle',
                moveId: null,
                combatProfile: {},
                damage: null,
                hits: null,
                block: null,
                delayed: false,
                pending: false,
            };
            enemy.planDue = false;
        }
    }
}

// An action runs for its owner: when the owner is a seat other than the active one, the seat's
// state (player, piles, hand rules, attributes) is the one the handlers act on.
function executeForOwner(combat, action)
{
    const owner = action.owner;
    const inOtherSeat = combat.runForSeat && owner && owner !== combat.player
        && combat.playerIdForEntity?.(owner);
    if (!inOtherSeat)
    {
        A.executeAction(combat, action);
        return;
    }
    combat.runForSeat(owner, () => A.executeAction(combat, action));
}

// True while the fight waits on the player: a card choice, a reaction or an ability being played.
function WaitingOnChoice(combat)
{
    return Boolean(combat.pendingReaction || combat.pendingAbilityPlay || hasCardChoice(combat));
}

// Lets what a live edit queued (a boss phase, a trigger) settle the way a command's actions do.
// Nothing runs while the fight waits on a choice, or when actions were already queued before the
// edit: those belong to a command still resolving and run when it goes on. Returns whether it ran.
function SettleQueue(combat, queuedBefore = 0)
{
    if (queuedBefore > 0 || WaitingOnChoice(combat))
    {
        return false;
    }
    drainQueue(combat);
    return true;
}

function drainQueue(combat)
{
    let guard = 0;
    while (combat.queue.length)
    {
        if (++guard > QUEUE_GUARD)
        {
            throw new Error('Action queue did not drain (possible infinite trigger loop)');
        }
        Causes.TagQueuedActions(combat);
        if (Reactions.beforeReactionAction(combat, combat.queue[0], reactionHooks))
        {
            return;
        }
        const action = combat.queue.shift();
        Reactions.startQueuedEnemy(combat, action);
        const actionCause = Causes.BeginActionCause(combat, action);
        try
        {
            executeForOwner(combat, action);
        }
        finally
        {
            Causes.EndActionCause(actionCause);
        }
        settleBrokenEnemyStances(combat);
        const group = action.meta?.expansionGroup;
        if (
            action.effect?.op === 'completeCombatAction' && !action.meta?.contactCompletion
            && action.source?.kind === 'enemy' && group?.enemyMoveStart
        )
        {
            // The head forecast has been spent. A follow-up replaces it through
            // presentIntent; a reaction pause on another actor must not revive it.
            if (!group.enemyMoveStart.reaction)
            {
                consumeEnemyIntent(combat, action.source, group.enemyMoveStart.moveId);
            }
        }
        if (hasCardChoice(combat))
        {
            return;
        }
        endCheck(combat);
        if (combat.result)
        {
            combat.queue.length = 0;
            return;
        }
    }
    endCheck(combat);
}

function endCheck(combat)
{
    if (combat.pendingExpansionActions > 0)
    {
        return;
    }
    if (combat.result)
    {
        return;
    }
    if (combat.pendingAbilityPlay)
    {
        return;
    }
    if (!combat.player.alive || combat.player.hp <= 0)
    {
        finishCombat(combat, 'defeat');
    }
    else if (combat.enemies.length > 0 && combat.enemies.every((e) => !e.alive))
    {
        finishCombat(combat, 'victory');
    }
}

function finishCombat(combat, result)
{
    RestoreLiveStats(combat); // every attribute and derived value returns to its fight-start value (HP trimmed)
    ClearFlux(combat, combat.player); // elemental flux ends with the fight
    combat.result = result;
    combat.phase = 'ended';
    Reactions.finishReactions(combat);
    combat.queue.length = 0;
    combat.emit('combatEnd', { victory: result === 'victory' });
    combat.queue.length = 0; // combatEnd triggers cannot enqueue combat actions
}

function consumeEnemyIntent(combat, enemy, moveId = enemy.intent?.moveId)
{
    // A held delayed payload is still next, even on a turn with no action.
    if (
        enemy.pendingMove || !enemy.intent || enemy.intent.kind === 'staggered'
        || enemy.intent.resolved || enemy.intent.moveId !== moveId
    )
    {
        return;
    }
    enemy.intent.resolved = true;
    combat.emit('enemyMoveEnded', { sourceId: enemy.id, moveId });
}

// Enemy reactions: the reaction move's actions and carrier, planned by the stack
// (engine/enemyReactions.js pushEnemyReaction) instead of the queue.
function planEnemyReactionMove(combat, enemy, moveId)
{
    const move = expandedEnemyMove(
        enemy,
        EnemyDefinitionOf(combat.registries, enemy).moves[moveId],
        moveId,
        combat,
    );
    const carrier = enemyMoveCarrier(enemy, move, moveId, combat);
    return {
        actions: enemyMoveActions(combat, enemy, move, moveId, carrier),
        carrier,
        target: combat.player,
        kind: move.intent,
    };
}

// The card play is linked in by the play code, which sits above the queue.
const reactionHooks = {
    play: null,
    drain: drainQueue,
    planEnemyReaction: planEnemyReactionMove,
};

function LinkCardPlay(play)
{
    reactionHooks.play = play;
}

function enemyMoveActions(combat, enemy, move, moveId, carrier)
{
    const actions = [];
    if (move.damage != null && carrier.combatProfile.maneuver !== 'counter')
    {
        actions.push({
            effect: {
                op: 'damage',
                target: 'player',
                amount: enemyMoveDamage(enemy, move),
                hits: move.hits != null ? move.hits : 1,
                ...(move.damageSchool ? { damageSchool: move.damageSchool } : {}),
            },
            source: enemy,
            owner: enemy,
            target: combat.player,
            card: carrier,
            meta: { moveId },
        });
    }
    if (
        move.block != null
        && !(carrier.combatProfile.maneuver === 'counter'
            && enemyCounterDefensePrimed(enemy, moveId))
    )
    {
        actions.push({
            effect: { op: 'block', target: 'self', amount: move.block },
            source: enemy,
            owner: enemy,
            target: combat.player,
            card: carrier,
            meta: { moveId },
        });
    }
    if (
        move.barrier != null
        && !(carrier.combatProfile.maneuver === 'counter'
            && enemyCounterDefensePrimed(enemy, moveId))
    )
    {
        actions.push({
            effect: { op: 'gainBarrier', target: 'self', amount: move.barrier },
            source: enemy,
            owner: enemy,
            target: enemy,
            card: carrier,
            meta: { moveId },
        });
    }
    for (const eff of move.effects || [])
    {
        if (
            carrier.combatProfile.maneuver !== 'counter'
            || ![
                'damage',
                'poiseDamage',
                ...(combat.combatExpansionVersion === 2 ? ['wardDamage'] : []),
            ].includes(eff.op)
        )
        {
            actions.push({
                effect: eff,
                source: enemy,
                owner: enemy,
                target: combat.player,
                card: carrier,
                meta: { moveId },
            });
        }
    }
    return scaleOwnElementActions(
        combat,
        enemy,
        carrier,
        actions,
        EnemyDefinitionOf(combat.registries, enemy),
    ); // own-element x1.25 (SPEC 4.7)
}

function buildIntent(move, moveId, enemy = null, combat = null)
{
    move = expandedEnemyMove(enemy || {}, move, moveId, combat);
    return {
        combatProfile: enemyMoveCarrier(enemy || {}, move, moveId, combat).combatProfile,
        kind: move.intent,
        moveId,
        damage: enemyMoveDamage(enemy, move),
        hits: move.damage != null ? (move.hits != null ? move.hits : 1) : null,
        block: move.block != null ? move.block : null,
        ...(combat?.combatExpansionVersion === 2 ? { barrier: move.barrier ?? null } : {}),
        delayed: !!move.delay,
        pending: false,
    };
}

export { WaitingOnChoice };
export { SettleQueue };
export const DrainQueue = drainQueue;
export const ConsumeEnemyIntent = consumeEnemyIntent;
export { reactionHooks };
export { LinkCardPlay };
export const EnemyMoveActions = enemyMoveActions;
export const BuildIntent = buildIntent;
