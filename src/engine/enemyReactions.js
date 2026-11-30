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

const ENEMY_REACTIONS_VERSION = 2;
const REACTION_WINDOW = Object.freeze({
    playerAction: 'playerAction',
    playerReaction: 'playerReaction',
});
const ALL_REACTION_WINDOWS = Object.freeze(Object.values(REACTION_WINDOW));
const ENTRY_SIDE_ENEMY = 'enemy';
const HALT_REASON = Object.freeze({
    enemyHalted: 'enemyHalted',
    targetGone: 'targetGone',
});
const COMBAT_EVENT = Object.freeze({
    reactionStacked: 'combatEnemyReactionStacked',
    moveStarted: 'enemyMoveStarted',
    moveEnded: 'enemyMoveEnded',
});
const REACTION_RNG_STREAM = 'enemyReaction';
const REACTIONS_MODULE = 'reactions';
const PLAYER_PHASE = 'player';
const SOLO_SEAT = 'player';
const ALWAYS_CHANCE = 1;
const NEVER_CHANCE = 0;
const ANY_INCOMING = 0;

function enemyCanReact(combat, enemy)
{
    // A Broken enemy has lost its action: it does not react.
    const isIdle = !enemy?.alive || enemy.skipNextTurn || enemy.broken;
    if (!EnemyReactionsActive(combat) || isIdle)
    {
        return false;
    }
    if (enemy.combatReactionTurn === combat.turn)
    {
        return false;
    }
    return !controlRestrictions(combat, enemy).locked;
}

function quoteReaction(
    combat,
    enemy,
    moveId,
    move,
)
{
    return Rounds.enemyMoveQuote(move, {
        enemy,
        moveId,
        combat,
    });
}

function reactionUnaffordable(
    combat,
    enemy,
    moveId,
    move,
)
{
    if (!core2ActionPolicyEnabled(combat))
    {
        return false;
    }
    const quote = quoteReaction(
        combat,
        enemy,
        moveId,
        move,
    );
    return quote.totalSp > Rounds.enemyAvailableSp(enemy);
}

function incomingQualifies(
    combat,
    move,
    incoming,
    incomingProfile,
)
{
    const { minIncoming = 1 } = move.reaction;
    // A hit-back move answers only what a melee Counter would cover; an unknown profile
    // (no incomingProfile passed) leaves the old behaviour.
    const isUncoveredHitBack = incomingProfile !== undefined && ReactionDealsDamage(move)
        && !MeleeCounterCovers(combat, incomingProfile);
    if (isUncoveredHitBack)
    {
        return false;
    }
    return minIncoming === ANY_INCOMING || (incoming > 0 && incoming >= minIncoming);
}

function reactionTaken(
    combat,
    rollKey,
    chance,
)
{
    if (chance >= ALWAYS_CHANCE)
    {
        return true;
    }
    if (chance <= NEVER_CHANCE)
    {
        return false;
    }
    combat.enemyReactionRolls ||= {};
    if (!(rollKey in combat.enemyReactionRolls))
    {
        if (combat._reactionPlaying)
        {
            return false;
        }
        const roll = combat.rng.float(REACTION_RNG_STREAM);
        combat.enemyReactionRolls[rollKey] = roll < chance;
    }
    return combat.enemyReactionRolls[rollKey];
}

function reactionCanPay(
    combat,
    enemy,
    quote,
)
{
    if (quote.totalSp > Rounds.enemyAvailableSp(enemy))
    {
        return false;
    }
    // A held back-row enemy's melee reaction cannot reach (its Advance would only spend a stack).
    return !(quote.advanceSp > 0 && BandsEnemyHeldBack(combat, enemy));
}

// SPEC 4.6b: SP spent reacting in the player's turn is owed once from the enemy's next
// refill through pendingStaminaLoss; the stamina spent now only gates further reactions.
function oweReactionStamina(
    combat,
    enemy,
    quote,
)
{
    if (combat.phase === PLAYER_PHASE && quote.sp > 0)
    {
        enemy.pendingStaminaLoss = (enemy.pendingStaminaLoss || 0) + quote.sp;
    }
}

function reactionMoveTaken(
    combat,
    offer,
    moveId,
    move,
)
{
    const isUnaffordable = reactionUnaffordable(
        combat,
        offer.enemy,
        moveId,
        move,
    );
    const isCandidate = !isUnaffordable && incomingQualifies(
        combat,
        move,
        offer.incoming,
        offer.incomingProfile,
    );
    if (!isCandidate)
    {
        return false;
    }
    const { chance = 1 } = move.reaction;
    return reactionTaken(
        combat,
        `${offer.rollPrefix}:${moveId}`,
        chance,
    );
}

function reactionQuote(
    combat,
    enemy,
    moveId,
)
{
    const move = EnemyMoveOf(
        combat.registries,
        enemy,
        moveId,
    );
    return quoteReaction(
        combat,
        enemy,
        moveId,
        move,
    );
}

function spPaymentFor(
    combat,
    enemy,
    moveId,
)
{
    const quote = reactionQuote(
        combat,
        enemy,
        moveId,
    );
    const isCommitted = reactionCanPay(
        combat,
        enemy,
        quote,
    ) && Rounds.commitEnemySp(
        combat,
        enemy,
        moveId,
        quote.sp,
    );
    if (!isCommitted)
    {
        return null;
    }
    oweReactionStamina(
        combat,
        enemy,
        quote,
    );
    return {
        sp: quote.sp,
        advanceSp: quote.advanceSp,
        totalSp: quote.totalSp,
    };
}

function planReactionCarrier(
    combat,
    stack,
    reaction,
    sink,
)
{
    const built = reaction.hooks.planEnemyReaction(
        combat,
        reaction.enemy,
        reaction.moveId,
        reaction.targetPlayerId,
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
    const planned = enqueueExpandedAction(
        combat,
        built.actions,
        {
            source: reaction.enemy,
            target: built.target,
            carrier,
        },
    );
    if (!planned)
    {
        throw new Error('An enemy reaction requires expanded combat');
    }
    planned.kind = built.kind || null;
    return planned;
}

function planReactionIntoSink(
    combat,
    stack,
    reaction,
    sink,
)
{
    const previous = combat.playerKey;
    const enqueue = combat.enqueue;
    const pendingCount = combat.pendingExpansionActions;
    try
    {
        return planReactionCarrier(
            combat,
            stack,
            reaction,
            sink,
        );
    }
    finally
    {
        combat.enqueue = enqueue;
        combat.pendingExpansionActions = pendingCount;
        if (combat.players)
        {
            reaction.hooks.setOwner?.(combat, previous);
        }
    }
}

function detachPlannedActions(combat, sink)
{
    return sink.map(({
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
}

function reactionEntry(
    combat,
    reaction,
    planned,
    sink,
)
{
    return {
        side: ENTRY_SIDE_ENEMY,
        ownerId: reaction.enemy.id,
        enemyId: reaction.enemy.enemyId,
        moveId: reaction.moveId,
        targetPlayerId: reaction.targetPlayerId,
        plan: {
            group: planned,
            actions: detachPlannedActions(combat, sink),
        },
    };
}

function emitReactionStacked(
    combat,
    group,
    entry,
    depth,
)
{
    combat.emit(COMBAT_EVENT.reactionStacked, {
        sourceId: entry.ownerId,
        enemyId: entry.enemyId,
        moveId: entry.moveId,
        targetPlayerId: entry.targetPlayerId,
        groupKey: group.key,
        depth,
    });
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
        ? {
            id: entity.id,
            playerId,
        }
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

function enemyById(combat, enemyId)
{
    return (combat.enemies || []).find(row => row.id === enemyId);
}

function playEnemyEntry(
    combat,
    entry,
    hooks,
)
{
    const enemy = enemyById(combat, entry.ownerId);
    if (enemy)
    {
        (enemy.performedMoves ||= []).push(entry.moveId);
    }
    combat.emit(COMBAT_EVENT.moveStarted, {
        sourceId: entry.ownerId,
        enemyId: entry.enemyId,
        moveId: entry.moveId,
        kind: entry.plan.group.kind ?? null,
        reaction: true,
    });
    combat.pendingExpansionActions = (combat.pendingExpansionActions || 0) + 1;
    for (const action of RelinkEnemyPlan(combat, entry.plan))
    {
        combat.queue.push(action);
    }
    hooks.drain(combat);
    // A drain that paused for a reaction has not resolved the move yet.
    if (!reactionPaused(combat))
    {
        combat.emit(COMBAT_EVENT.moveEnded, {
            sourceId: entry.ownerId,
            moveId: entry.moveId,
            reaction: true,
        });
    }
}

function restoreAfterEnemyPlan(
    combat,
    savedQueue,
    wasPlaying,
)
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
    combat.queue = savedQueue;
    if (combat.result)
    {
        savedQueue.length = 0;
    }
    else
    {
        savedQueue.unshift(...left);
    }
}

function windowClosed(
    combat,
    group,
    reactionWindow,
)
{
    const carrier = group.carrier;
    return !FightReacts(combat, reactionWindow) || group.counterReturn
        || carrier?.combatReaction || carrier?.reactionDepth;
}

function enemyEntriesStacked(combat, group)
{
    const stacked = combat.reactionStack?.groupKey === group.key
        ? combat.reactionStack.entries
        : [];
    return stacked.filter(entry => entry.side === ENTRY_SIDE_ENEMY).length;
}

function windowIncoming(
    group,
    reactionWindow,
    pushed,
    enemy,
)
{
    return reactionWindow === REACTION_WINDOW.playerAction
        ? IncomingAgainst(group, enemy.id)
        : pushed.incoming?.[enemy.id] || 0;
}

// The window opens for enemies the root card targets, or (playerReaction) that own the root
// or that the root card targets; the decision then qualifies on `incoming`.
function windowOpensFor(
    group,
    reactionWindow,
    enemy,
    incoming,
)
{
    if (reactionWindow === REACTION_WINDOW.playerAction)
    {
        return incoming > 0;
    }
    return group.sourceId === enemy.id || IncomingAgainst(group, enemy.id) > 0;
}

function windowEntryFor(
    combat,
    openWindow,
    enemy,
    incoming,
)
{
    // R5 covers the playerAction window (the root card is the incoming action).
    const incomingProfile = openWindow.reactionWindow === REACTION_WINDOW.playerAction
        ? combatProfileOf(openWindow.group.carrier) || undefined
        : undefined;
    const moveId = DecideEnemyReaction(
        combat,
        enemy,
        openWindow.reactionWindow,
        {
            groupKey: openWindow.group.key,
            windowIndex: openWindow.index,
            incoming,
            incomingProfile,
        },
    );
    if (!moveId)
    {
        return null;
    }
    return PushEnemyReaction(
        combat,
        openWindow.group,
        enemy,
        moveId,
        openWindow.targetPlayerId,
        openWindow.hooks,
    );
}

function windowCap(combat)
{
    return configuredModule(combat, REACTIONS_MODULE)?.chainLimit
        ?? combat.reactionRules.stack.maxDepth;
}

function windowEntries(
    combat,
    openWindow,
    pushed,
    cap,
)
{
    const pushedEntries = [];
    for (const enemy of combat.enemies)
    {
        if (enemyEntriesStacked(combat, openWindow.group) >= cap)
        {
            break;
        }
        const incoming = windowIncoming(
            openWindow.group,
            openWindow.reactionWindow,
            pushed,
            enemy,
        );
        const isOpen = windowOpensFor(
            openWindow.group,
            openWindow.reactionWindow,
            enemy,
            incoming,
        );
        const entry = isOpen && windowEntryFor(
            combat,
            openWindow,
            enemy,
            incoming,
        );
        if (entry)
        {
            pushedEntries.push(entry);
        }
    }
    return pushedEntries;
}

function stackReaction(
    combat,
    group,
    reaction,
    spPayment,
)
{
    const { enemy } = reaction;
    const stack = combat.reactionStack ||= {
        groupKey: group.key,
        entries: [],
        resolving: false,
    };
    const sink = [];
    const planned = planReactionIntoSink(
        combat,
        stack,
        reaction,
        sink,
    );
    const entry = reactionEntry(
        combat,
        reaction,
        planned,
        sink,
    );
    if (spPayment)
    {
        entry.spPayment = spPayment;
    }
    stack.entries.push(entry);
    enemy.combatReactionTurn = combat.turn;
    emitReactionStacked(
        combat,
        group,
        entry,
        stack.entries.length,
    );
    return entry;
}

// Version 2 with the flag. Absent (or a version-1 snapshot) means no enemy reactions.
export const EnemyReactionsActive = combat =>
    combat.reactionRulesVersion === ENEMY_REACTIONS_VERSION
    && combat.reactionRules?.enemyReactions === true;

// The enemy's reaction moves that list `window`, in authored order.
export function ReactionMovesOf(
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
export function IncomingAgainst(source, id)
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

// The move this enemy takes for one window, or null: the first eligible reaction move whose
// incoming damage qualifies and whose chance is taken (one memoised draw per window).
export function DecideEnemyReaction(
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
    if (!enemyCanReact(combat, enemy))
    {
        return null;
    }
    const moves = ReactionMovesOf(
        combat,
        enemy,
        reactionWindow,
    );
    const offer = {
        enemy,
        incoming,
        incomingProfile,
        rollPrefix: `${groupKey}:${windowIndex}:${enemy.id}`,
    };
    const taken = moves.find(([moveId, move]) =>
        reactionMoveTaken(
            combat,
            offer,
            moveId,
            move,
        )
    );
    return taken
        ? taken[0]
        : null;
}

// Cleared at each player-turn start (the memo is per window of one turn's roots).
export function ClearEnemyReactionRolls(combat)
{
    delete combat.enemyReactionRolls;
}

// Any enemy of this fight holds a reaction move (for `window`, or for either window).
// Without one the window machinery stays out of the state, as in a flag-off run.
export function FightReacts(combat, reactionWindow = null)
{
    if (!EnemyReactionsActive(combat))
    {
        return false;
    }
    const windows = reactionWindow
        ? [reactionWindow]
        : ALL_REACTION_WINDOWS;
    return (combat.enemies || []).some(enemy =>
        windows.some(name =>
            ReactionMovesOf(
                combat,
                enemy,
                name,
            ).length
        )
    );
}

/**
 * Commit at push: plan the reaction move as a combatReaction carrier into a sink (no crit
 * draw, nothing enqueued) and stack it; relinkEnemyPlan reconnects its id references later.
 */
export function PushEnemyReaction(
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
        spPayment = spPaymentFor(
            combat,
            enemy,
            moveId,
        );
        if (!spPayment)
        {
            return null;
        }
    }
    const reaction = {
        enemy,
        moveId,
        targetPlayerId,
        hooks,
    };
    return stackReaction(
        combat,
        group,
        reaction,
        spPayment,
    );
}

// The committed plan's actions bound to the entities of `combat`, all sharing one group.
export function RelinkEnemyPlan(combat, plan)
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
export function SeatGone(combat, playerId)
{
    const seat = combat.players?.get(playerId);
    const body = combat.players
        ? seat?.entity
        : combat.player;
    const isDisconnected = !!combat.players && seat?.connected !== true;
    return !body?.alive || body.hp <= 0 || isDisconnected;
}

// Why an enemy entry fizzles when reached: its enemy is dead, staggered or locked
// (enemyHalted), or its target seat is dead or gone (targetGone). Null when it plays.
export function EnemyEntryHalt(combat, entry)
{
    const enemy = enemyById(combat, entry.ownerId);
    const isHalted = !enemy?.alive || enemy.hp <= 0 || enemy.skipNextTurn
        || controlRestrictions(combat, enemy).locked;
    if (isHalted)
    {
        return HALT_REASON.enemyHalted;
    }
    return SeatGone(combat, entry.targetPlayerId)
        ? HALT_REASON.targetGone
        : null;
}

// Runs one enemy entry's committed plan on its own queue, as a reaction, so no window, rider
// roll or automatic Counter return chains from it. Returns the halt reason when it fizzled.
export function RunEnemyPlan(
    combat,
    entry,
    hooks,
)
{
    const halted = EnemyEntryHalt(combat, entry);
    if (halted)
    {
        return halted;
    }
    const savedQueue = combat.queue;
    combat.queue = [];
    hooks.setOwner?.(combat, entry.targetPlayerId);
    const wasPlaying = combat._reactionPlaying;
    combat._reactionPlaying = true;
    try
    {
        playEnemyEntry(
            combat,
            entry,
            hooks,
        );
    }
    finally
    {
        restoreAfterEnemyPlan(
            combat,
            savedQueue,
            wasPlaying,
        );
    }
    return null;
}

// The acting seat of a player-card root ('player' in solo), else null.
export function PlayerRootSeat(combat, group)
{
    if (!group?.carrier?.instanceId)
    {
        return null;
    }
    const isEnemyRoot = (combat.enemies || []).some(enemy => enemy.id === group.sourceId);
    if (isEnemyRoot)
    {
        return null;
    }
    return combat.players
        ? group.sourcePlayerId || null
        : SOLO_SEAT;
}

/**
 * One enemy window on `group`'s root, in roster order, each enemy at most once and enemy
 * entries capped at maxDepth in total. Returns the entries pushed.
 */
export function OpenEnemyWindow(
    combat,
    group,
    reactionWindow,
    pushed,
    hooks,
)
{
    const isClosed = windowClosed(
        combat,
        group,
        reactionWindow,
    );
    if (isClosed)
    {
        return [];
    }
    const index = group.enemyWindows || 0;
    group.enemyWindows = index + 1;
    const targetPlayerId = reactionWindow === REACTION_WINDOW.playerAction
        ? PlayerRootSeat(combat, group)
        : pushed.ownerId;
    if (!targetPlayerId)
    {
        return [];
    }
    const openWindow = {
        group,
        reactionWindow,
        index,
        targetPlayerId,
        hooks,
    };
    return windowEntries(
        combat,
        openWindow,
        pushed,
        windowCap(combat),
    );
}

// Lowercase names stay for existing importers until they move to the PascalCase names.
export const enemyReactionsActive = EnemyReactionsActive;
export const reactionMovesOf = ReactionMovesOf;
export const incomingAgainst = IncomingAgainst;
export const decideEnemyReaction = DecideEnemyReaction;
export const clearEnemyReactionRolls = ClearEnemyReactionRolls;
export const fightReacts = FightReacts;
export const pushEnemyReaction = PushEnemyReaction;
export const relinkEnemyPlan = RelinkEnemyPlan;
export const seatGone = SeatGone;
export const enemyEntryHalt = EnemyEntryHalt;
export const runEnemyPlan = RunEnemyPlan;
export const playerRootSeat = PlayerRootSeat;
export const openEnemyWindow = OpenEnemyWindow;
