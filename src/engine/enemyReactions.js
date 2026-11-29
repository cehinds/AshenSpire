import { configuredModule } from './gameProfileCombat.js';
import { core2ActionPolicyEnabled } from '../model/core2ActionPolicy.js';
// The adapter loads preview -> tactics -> reactions -> this module. Resolve
// its policy helpers at use time, after that production-bundle cycle completes.
import * as Rounds from './combatRoundsAdapter.js';
// Enemy reactions (docs/combat-card-traits-contract.md, "Enemy reactions").
// A reaction move is an enemy move with `reaction: { on, minIncoming, chance }`.
// openEnemyWindow asks decideEnemyReaction for each enemy in roster order and commits
// a taken move's plan at push (pushEnemyReaction); runEnemyPlan plays it when the stack
// (engine/combatReactions.js) reaches it.
import { controlRestrictions } from './combatStatusControl.js';
import { enqueueExpandedAction } from './combatExpansionActions.js';
// The move adapter is initialized through normalPreview. Keep this cyclic
// dependency as a bare side-effect line (nothing here reads it) so the production
// bundle's module order is unchanged.
import './normalPreview.js';
import { MeleeCounterCovers, combatProfileOf } from './combatMatchups.js';
import { reactionPaused } from './reactionState.js';
import { BandsEnemyHeldBack } from './bandRows.js';
import { EnemyDefinitionOf, EnemyMoveOf } from '../model/enemyMoveSet.js';

// Version 2 with the flag. Absent (or a version-1 snapshot) means no enemy reactions.
export const enemyReactionsActive = combat =>
    combat.reactionRulesVersion === 2 && combat.reactionRules?.enemyReactions === true;

// The enemy's reaction moves that list `window`, in authored order.
export function reactionMovesOf(
    combat,
    enemy,
    reactionWindow,
)
{
    const definition = EnemyDefinitionOf(combat.registries, enemy);
    return Object.entries(definition?.moves || {}).filter(([id, move]) =>
        move.reaction?.on?.includes(reactionWindow)
        && (!move.locked || (enemy.unlockedMoves || []).includes(id))
    );
}

// The largest positive contact amount aimed at `id` in a group (or a committed plan,
// whose planned group is `plan.group`). Zero when nothing positive targets it.
export function incomingAgainst(source, id)
{
    const group = source?.targets
        ? source
        : source?.group;
    let best = 0;
    for (const row of Object.values(group?.targets || {}))
    {
        if (row.id !== id && row.playerId !== id)
        {
            continue;
        }
        for (const contact of row.contacts || [])
        {
            if (contact.amount > best)
            {
                best = contact.amount;
            }
        }
    }
    return best;
}

// A reaction move that deals damage (hit-back): damage or counterDamage above zero.
export const ReactionDealsDamage = move =>
    Number(move?.damage) > 0 || Number(move?.counterDamage) > 0;

// The move this enemy takes for one window, or null. Eligibility first (alive, not
// staggered, not control-locked, one reaction per combat turn). Then each reaction move
// in authored order: it qualifies when the incoming damage against this enemy is positive
// and at least minIncoming (default 1). minIncoming 0 needs no incoming damage: it qualifies
// on any push in its window, a pure Block included. chance 1 is taken and 0 is not, without a draw;
// otherwise one draw on the enemyReaction stream decides it, memoised per window in
// combat.enemyReactionRolls. A candidate state (combat._reactionPlaying) reads the memo only:
// an unmemoised roll there is "does not react" and never draws.
export function decideEnemyReaction(
    combat,
    enemy,
    reactionWindow,
    {
        groupKey,
        windowIndex,
        incoming,
        incomingProfile,
    },
)
{
    if (!enemyReactionsActive(combat) || !enemy?.alive || enemy.skipNextTurn || enemy.broken)
    {
        return null; // a Broken enemy has lost its action: it does not react (Wave 3)
    }
    if (enemy.combatReactionTurn === combat.turn)
    {
        return null;
    }
    if (controlRestrictions(combat, enemy).locked)
    {
        return null;
    }
    for (
        const [moveId, move] of reactionMovesOf(
            combat,
            enemy,
            reactionWindow,
        )
    )
    {
        if (
            core2ActionPolicyEnabled(combat)
            && Rounds.enemyMoveQuote(move, {
                enemy,
                moveId,
                combat,
            }).totalSp
                > Rounds.enemyAvailableSp(enemy)
        )
        {
            continue;
        }
        const { minIncoming = 1, chance = 1 } = move.reaction;
        // Owner 2026-11-13: a hit-back move answers only what a melee Counter would cover. An unknown
        // incoming profile (no incomingProfile passed) leaves the old behaviour.
        if (
            incomingProfile !== undefined && ReactionDealsDamage(move)
            && !MeleeCounterCovers(combat, incomingProfile)
        )
        {
            continue;
        }
        if (minIncoming !== 0 && !(incoming > 0 && incoming >= minIncoming))
        {
            continue;
        }
        if (chance >= 1)
        {
            return moveId;
        }
        if (chance <= 0)
        {
            continue;
        }
        const key = `${groupKey}:${windowIndex}:${enemy.id}:${moveId}`;
        combat.enemyReactionRolls ||= {};
        if (!(key in combat.enemyReactionRolls))
        {
            if (combat._reactionPlaying)
            {
                continue;
            }
            combat.enemyReactionRolls[key] = combat.rng.float('enemyReaction') < chance;
        }
        if (combat.enemyReactionRolls[key])
        {
            return moveId;
        }
    }
    return null;
}

// Cleared at each player-turn start (the memo is per window of one turn's roots).
export function clearEnemyReactionRolls(combat)
{
    delete combat.enemyReactionRolls;
}

// Any enemy of this fight holds a reaction move (for `window`, or for either window).
// Without one the window machinery stays out of the state entirely, so such a fight
// is identical to a flag-off run.
export function fightReacts(combat, reactionWindow = null)
{
    if (!enemyReactionsActive(combat))
    {
        return false;
    }
    const windows = reactionWindow
        ? [reactionWindow]
        : ['playerAction', 'playerReaction'];
    return (combat.enemies || []).some(enemy =>
        windows.some(name =>
            reactionMovesOf(
                combat,
                enemy,
                name,
            ).length
        )
    );
}

const refOf = (combat, entity) =>
{
    if (!entity)
    {
        return null;
    }
    const playerId = combat.players
        ? combat.playerIdForEntity?.(entity)
        : null;
    return playerId
        ? { id: entity.id, playerId }
        : { id: entity.id };
};
function entityOf(combat, ref)
{
    if (!ref)
    {
        return null;
    }
    if (ref.playerId)
    {
        return combat.players?.get(ref.playerId)?.entity || null;
    }
    if (!combat.players && combat.player && ref.id === combat.player.id)
    {
        return combat.player;
    }
    return (combat.enemies || []).find(enemy => enemy.id === ref.id) || null;
}

/**
 * Commit at push: plan the reaction move as a combatReaction carrier into a sink (no
 * crit draw, nothing enqueued) and stack it as `{ side: 'enemy', ownerId, moveId,
 * targetPlayerId, plan }`. The plan keeps id references only; relinkEnemyPlan
 * reconnects them to the live (or candidate) entities when it runs.
 */
export function pushEnemyReaction(
    combat,
    group,
    enemy,
    moveId,
    targetPlayerId,
    hooks,
)
{
    let spPayment;
    if (core2ActionPolicyEnabled(combat))
    {
        const move = EnemyMoveOf(
            combat.registries,
            enemy,
            moveId,
        );
        const quote = Rounds.enemyMoveQuote(move, {
            enemy,
            moveId,
            combat,
        });
        if (quote.totalSp > Rounds.enemyAvailableSp(enemy))
        {
            return null;
        }
        if (quote.advanceSp > 0 && BandsEnemyHeldBack(combat, enemy))
        {
            return null; // a held back-row enemy's melee reaction cannot reach (its Advance would only spend a stack)
        }
        if (
            !Rounds.commitEnemySp(
                combat,
                enemy,
                moveId,
                quote.sp,
            )
        )
        {
            return null;
        }
        // SPEC §4.6b (owner, 2026-11-02): SP spent reacting in the player's turn comes out of the enemy's next turn. It is
        // owed once through pendingStaminaLoss (refill = max - loss at enemyOwnerTurnStart); the stamina spent now only
        // gates further reactions this turn, since that refill replaces it.
        if (combat.phase === 'player' && quote.sp > 0)
        {
            enemy.pendingStaminaLoss = (enemy.pendingStaminaLoss || 0) + quote.sp;
        }
        spPayment = {
            sp: quote.sp,
            advanceSp: quote.advanceSp,
            totalSp: quote.totalSp,
        };
    }
    const stack = combat.reactionStack ||= {
        groupKey: group.key,
        entries: [],
        resolving: false,
    };
    const previous = combat.playerKey;
    const sink = [];
    const enqueue = combat.enqueue, pendingCount = combat.pendingExpansionActions;
    let planned;
    try
    {
        const built = hooks.planEnemyReaction(
            combat,
            enemy,
            moveId,
            targetPlayerId,
        );
        const carrier = {
            ...built.carrier,
            combatReaction: true,
            reactionDepth: stack.entries.length + 1,
        };
        for (const action of built.actions)
        {
            action.card = carrier;
        }
        combat.enqueue = action => sink.push(action);
        planned = enqueueExpandedAction(
            combat,
            built.actions,
            {
                source: enemy,
                target: built.target,
                carrier,
            },
        );
        if (!planned)
        {
            throw new Error('An enemy reaction requires expanded combat');
        }
        planned.kind = built.kind || null;
    }
    finally
    {
        combat.enqueue = enqueue;
        combat.pendingExpansionActions = pendingCount;
        if (combat.players)
        {
            hooks.setOwner?.(combat, previous);
        }
    }
    const actions = sink.map(({
        source,
        owner,
        target,
        meta: actionMeta,
        ...action
    }) =>
    {
        const { expansionGroup, ...keptMeta } = actionMeta || {};
        return {
            ...action,
            meta: keptMeta,
            sourceRef: refOf(combat, source),
            ownerRef: refOf(combat, owner),
            targetRef: refOf(combat, target),
        };
    });
    const entry = {
        side: 'enemy',
        ownerId: enemy.id,
        enemyId: enemy.enemyId,
        moveId,
        targetPlayerId,
        plan: {
            group: planned,
            actions,
        },
        ...(spPayment
            ? { spPayment }
            : {}),
    };
    stack.entries.push(entry);
    enemy.combatReactionTurn = combat.turn;
    combat.emit('combatEnemyReactionStacked', {
        sourceId: enemy.id,
        enemyId: enemy.enemyId,
        moveId,
        targetPlayerId,
        groupKey: group.key,
        depth: stack.entries.length,
    });
    return entry;
}

// The committed plan's actions bound to the entities of `combat`, all sharing one group.
export function relinkEnemyPlan(combat, plan)
{
    return plan.actions.map(({
        sourceRef,
        ownerRef,
        targetRef,
        meta: actionMeta,
        ...action
    }) => ({
        ...action,
        source: entityOf(combat, sourceRef),
        owner: entityOf(combat, ownerRef),
        target: entityOf(combat, targetRef),
        meta: {
            ...actionMeta,
            expansionGroup: plan.group,
        },
    }));
}

// A seat that can no longer act: dead (or at 0 HP before the end check marks it), or
// a co-op seat that disconnected.
export function seatGone(combat, playerId)
{
    const seat = combat.players?.get(playerId);
    const body = combat.players
        ? seat?.entity
        : combat.player;
    return !body?.alive || body.hp <= 0 || (!!combat.players && seat?.connected !== true);
}

// Why an enemy entry fizzles when reached: its enemy is dead, staggered or locked
// (enemyHalted), or its target seat is dead or gone (targetGone). Null when it plays.
export function enemyEntryHalt(combat, entry)
{
    const enemy = (combat.enemies || []).find(row => row.id === entry.ownerId);
    if (
        !enemy?.alive || enemy.hp <= 0 || enemy.skipNextTurn
        || controlRestrictions(combat, enemy).locked
    )
    {
        return 'enemyHalted';
    }
    return seatGone(combat, entry.targetPlayerId)
        ? 'targetGone'
        : null;
}

// Runs one enemy entry's committed plan in `combat` (live resolution or an offer check's
// candidate) on its own queue, as a reaction, so no window, rider roll or automatic
// Counter return chains from it. Returns the halt reason when it fizzled instead.
export function runEnemyPlan(
    combat,
    entry,
    hooks,
)
{
    const halted = enemyEntryHalt(combat, entry);
    if (halted)
    {
        return halted;
    }
    const saved = combat.queue;
    combat.queue = [];
    hooks.setOwner?.(combat, entry.targetPlayerId);
    const wasPlaying = combat._reactionPlaying;
    combat._reactionPlaying = true;
    try
    {
        const enemy = (combat.enemies || []).find(row => row.id === entry.ownerId);
        if (enemy)
        {
            (enemy.performedMoves ||= []).push(entry.moveId);
        }
        combat.emit('enemyMoveStarted', {
            sourceId: entry.ownerId,
            enemyId: entry.enemyId,
            moveId: entry.moveId,
            kind: entry.plan.group.kind ?? null,
            reaction: true,
        });
        combat.pendingExpansionActions = (combat.pendingExpansionActions || 0) + 1;
        for (const action of relinkEnemyPlan(combat, entry.plan))
        {
            combat.queue.push(action);
        }
        hooks.drain(combat);
        // A drain that paused for a reaction has not resolved the move yet.
        if (!reactionPaused(combat))
        {
            combat.emit('enemyMoveEnded', {
                sourceId: entry.ownerId,
                moveId: entry.moveId,
                reaction: true,
            });
        }
    }
    finally
    {
        if (wasPlaying)
        {
            combat._reactionPlaying = wasPlaying;
        }
        else
        {
            delete combat._reactionPlaying;
        }
        const left = combat.queue;
        combat.queue = saved;
        if (combat.result)
        {
            saved.length = 0;
        }
        else
        {
            saved.unshift(...left);
        }
    }
    return null;
}

// The acting seat of a player-card root ('player' in solo), else null.
export function playerRootSeat(combat, group)
{
    if (
        !group?.carrier?.instanceId
        || (combat.enemies || []).some(enemy => enemy.id === group.sourceId)
    )
    {
        return null;
    }
    return combat.players
        ? group.sourcePlayerId || null
        : 'player';
}

/**
 * One enemy window on `group`'s root. playerAction: enemies the root card hits with a
 * positive contact. playerReaction: enemies that own the (non Counter-return) root or
 * that the pushed player entry targets; each qualifies on the pushed card's contact
 * against it. Roster order, each enemy at most once, enemy entries capped at maxDepth
 * in total. Returns the entries pushed.
 */
export function openEnemyWindow(
    combat,
    group,
    reactionWindow,
    pushed,
    hooks,
)
{
    if (
        !fightReacts(combat, reactionWindow) || group.counterReturn || group.carrier?.combatReaction
        || group.carrier?.reactionDepth
    )
    {
        return [];
    }
    const index = group.enemyWindows || 0;
    group.enemyWindows = index + 1;
    const targetPlayerId = reactionWindow === 'playerAction'
        ? playerRootSeat(combat, group)
        : pushed.ownerId;
    if (!targetPlayerId)
    {
        return [];
    }
    const cap = configuredModule(combat, 'reactions')?.chainLimit
        ?? combat.reactionRules.stack.maxDepth;
    const pushedEntries = [];
    for (const enemy of combat.enemies)
    {
        const stacked = combat.reactionStack?.groupKey === group.key
            ? combat.reactionStack.entries
            : [];
        if (stacked.filter(entry => entry.side === 'enemy').length >= cap)
        {
            break;
        }
        const incoming = reactionWindow === 'playerAction'
            ? incomingAgainst(group, enemy.id)
            : pushed.incoming?.[enemy.id] || 0;
        // The window opens for enemies the root card targets, or (playerReaction) that own the
        // root or that the root card targets (contract); the decision then qualifies on `incoming`.
        if (
            reactionWindow === 'playerAction'
                ? !(incoming > 0)
                : group.sourceId !== enemy.id && !(incomingAgainst(group, enemy.id) > 0)
        )
        {
            continue;
        }
        // R5 covers the playerAction window (the root card is the incoming action); a playerReaction push is not an attack.
        const incomingProfile = reactionWindow === 'playerAction'
            ? combatProfileOf(group.carrier) || undefined
            : undefined;
        const moveId = decideEnemyReaction(
            combat,
            enemy,
            reactionWindow,
            {
                groupKey: group.key,
                windowIndex: index,
                incoming,
                incomingProfile,
            },
        );
        if (moveId)
        {
            const entry = pushEnemyReaction(
                combat,
                group,
                enemy,
                moveId,
                targetPlayerId,
                hooks,
            );
            if (entry)
            {
                pushedEntries.push(entry);
            }
        }
    }
    return pushedEntries;
}
