// src/engine/combat/combatDebug.js — debug edits to a live fight (Studio playtest).

import { EnemyDefinitionOf } from '../../model/enemyMoveSet.js';
import { RestoreStatusState } from '../statuses.js';
import { primeEnemyCounter } from '../combatCardTactics.js';
import { clearCombatCounter } from '../combatMatchups.js';
import * as A from '../actions.js';
import * as DebugActions from '../debugActions.js';
import { applyFreeCardUpgrade, cardUpgradeStepsOn } from '../../model/cardUpgradeService.js';
import {
    SettleQueue,
    DrainQueue as drainQueue,
    BuildIntent as buildIntent,
} from './combatQueue.js';


// What a debug action may call by name: the fight's own queue drain and enemy intent, and a card's
// upgraded flag, which the engine's upgrade opcode sets the same way.
const debugActionHooks = {
    drain: (combat) => drainQueue(combat),
    settle: (combat) => SettleQueue(combat),
    calls: {
        forceMove: (combat, scope) => ForceEnemyMove(combat, scope.entity, scope.args.moveId),
        upgradeInstance: (combat, scope) => UpgradeInstance(combat, scope.args.cardInstanceId),
        duplicateInstance: (combat, scope) => DuplicateInstance(combat, scope.args.cardInstanceId),
        restoreInstance: (combat, scope) => RestoreInstance(combat, scope.args),
        setHp: (combat, scope, step) =>
            SetFighterHp(combat, scope.entity, scope.derived.wanted, step.cause),
        // An absolute set: gain modifiers (resistance) and hooks do not run again on a restore.
        restoreStatusState: (combat, scope) =>
            RestoreStatusState(combat, scope.entity, scope.args.status, scope.args.state),
    },
};

// An absolute HP through the plain HP paths (clamps, events, death checks), so no healing
// modifier or Survivor allowance applies, as a heal would.
function SetFighterHp(combat, fighter, wanted, cause)
{
    if (wanted < fighter.hp)
    {
        A.applyLoseHp(combat, fighter, fighter.hp - wanted, cause);
        return;
    }
    A.applyHeal(combat, fighter, wanted - fighter.hp);
}

// The card a debug action names, wherever it lies in the piles.
function CardInPlay(combat, instanceId)
{
    const card = Object.values(combat.piles).flat().find((own) => own.instanceId === instanceId);
    if (!card)
    {
        throw new Error(`No card '${instanceId}' in play`);
    }
    return card;
}

// Puts a card's upgrade fields back as a debug action captured them; null means the field was
// absent.
function RestoreInstance(combat, args)
{
    const card = CardInPlay(combat, args.cardInstanceId);
    ['upgraded', 'upgradeSteps'].forEach((field) =>
    {
        if (args[field] === null || args[field] === undefined)
        {
            delete card[field];
            return;
        }
        card[field] = structuredClone(args[field]);
    });
    combat.emit('cardModified', {
        cardInstanceId: card.instanceId,
        cardId: card.cardId,
        changes: { restored: true },
    });
}

// A copy of a card in play, with every per-instance field it carries (upgrade, steps, charges)
// and a new instance id; it goes to the bottom of the hand, or the discard when the hand is full.
function DuplicateInstance(combat, instanceId)
{
    const card = CardInPlay(combat, instanceId);
    const copy = {
        ...structuredClone(card),
        instanceId: combat.nextInstanceId(),
    };
    const handIsFull = combat.piles.hand.length >= combat.handMax;
    (handIsFull ? combat.piles.discard : combat.piles.hand).push(copy);
    combat.emit('cardModified', {
        cardInstanceId: copy.instanceId,
        cardId: copy.cardId,
        changes: { upgraded: copy.upgraded },
    });
}

// An upgrade the way the game gives one: with card ranks on (Core) the next step of the upgrade
// service is added, otherwise the single authored upgrade is switched on.
function UpgradeInstance(combat, instanceId)
{
    const card = CardInPlay(combat, instanceId);
    if (cardUpgradeStepsOn(combat))
    {
        applyFreeCardUpgrade(combat.run ?? combat, combat.registries, card);
    }
    else if (card.upgraded || !combat.registries.cards.get(card.cardId).upgrade)
    {
        throw new Error('That card cannot be upgraded.');
    }
    else
    {
        card.upgraded = true;
    }
    combat.emit('cardModified', {
        cardInstanceId: instanceId,
        cardId: card.cardId,
        changes: { upgraded: true },
    });
}

/** Makes this enemy's next move the named one, as its shown intent (a debug action). */
function ForceEnemyMove(combat, enemy, moveId)
{
    const def = EnemyDefinitionOf(combat.registries, enemy);
    if (enemy.kind !== 'enemy' || !enemy.alive || !Object.hasOwn(def.moves, moveId))
    {
        throw new Error(`Cannot force move '${moveId}'`);
    }
    if (enemy.pendingMove)
    {
        // A charge only ends by resolving, as in play: refuse rather than report a move
        // that would not run.
        throw new Error(DebugActions.ChargingRefusal(moveId, enemy.pendingMove.moveId));
    }
    clearCombatCounter(enemy, combat);
    enemy.intent = buildIntent(def.moves[moveId], moveId, enemy, combat);
    primeEnemyCounter(combat, enemy, def.moves[moveId], moveId);
    enemy.plannedMoves = [];
    combat.emit('enemyMoveForced', { sourceId: enemy.id, moveId });
}

export { debugActionHooks };
export { ForceEnemyMove };
