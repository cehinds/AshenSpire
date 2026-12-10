// src/engine/actions/actionHp.js — the resources module's HP ops: lose HP, heal, and what follows an HP change.

import { proposalThreshold } from '../proposalStatusRuntime.js';
import * as Triggers from '../triggers.js';
import {
    reviveTokenFor,
    reviveHp,
    adjustCount,
} from '../../model/consumables.js';


// Every player entity is id 'player', so in co-op an hpLost receipt names the
// seat it cost, as damageDealt does; readers (triggers, haptics) cannot tell an
// ally from the owner by targetId alone. Solo stamps nothing.
function seatOf(ctx, target) {
  return ctx.playerIdForEntity && target.kind === 'player' ? { targetPlayerId: ctx.playerIdForEntity(target) } : {};
}

/** loseHp — direct HP loss: ignores ALL attack modifiers AND block (SPEC §4.2). */
function applyLoseHp(ctx, target, amount, cause = 'effect', death = {}) {
  if (!target || !target.alive) return 0;
  const n = Math.max(0, Math.floor(amount));
  if (n === 0) return 0;
  target.hp -= n;
  ctx.emit('hpLost', { ...seatOf(ctx, target), targetId: target.id, amount: n, cause });
  afterHpChange(ctx, target, death);
  return n;
}

function applyHeal(ctx, target, amount) {
  if (!target || !target.alive) return 0;
  const n = Math.max(0, Math.floor(amount));
  const gained = Math.min(n, target.maxHp - target.hp);
  target.hp += gained;
  const playerId = target.kind === 'player' && typeof ctx.playerIdForEntity === 'function'
    ? ctx.playerIdForEntity(target)
    : null;
  ctx.emit('healed', {
    targetId: target.id,
    // `playerId` for the readers that always had it; `targetPlayerId` so
    // eventTargetIsOwner resolves the HEALED seat in co-op, as it does for a
    // hit — an ally's heal is the ally's, not the active seat's.
    ...(playerId ? { playerId, targetPlayerId: playerId } : {}),
    amount: gained,
    requested: n,
  });
  afterHpChange(ctx, target);
  return gained;
}

function afterHpChange(ctx, target, death = {}) {
  if(target.hp>0) proposalThreshold(ctx,target);
  // THE DEATH-PREVENTION HOOK (SPEC §14.3): the player about to drop to 0 HP
  // spends one revive token from the fight's copy of the counts and rises at
  // hpPct of max. The copy rides the combat snapshot, so a fight saved after a
  // revive and reloaded still has the token spent; the run's owner settles it
  // back at combat end. Solo only: a co-op seat carries no consumables.
  if (target.hp <= 0 && target.alive && target.kind === 'player' && target === ctx.player && ctx.consumables) {
    const token = reviveTokenFor(ctx.registries, ctx.consumables);
    if (token) {
      adjustCount(ctx.consumables, token.id, -1);
      target.hp = reviveHp(target.maxHp, token.hpPct);
      ctx.emit('reviveSpent', { targetId: target.id, consumableId: token.id, hp: target.hp, left: ctx.consumables[token.id] || 0 });
    }
  }
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    if (target.kind === 'enemy') {
      ctx.emit('enemyDied', { targetId: target.id, enemyId: target.enemyId, ...death });
    }
    // Player death is finalized by combat.js's end-of-combat check.
  }
  Triggers.checkPhases(ctx);
}

export const SeatOf = seatOf;
export const ApplyLoseHp = applyLoseHp;
export const ApplyHeal = applyHeal;
export const AfterHpChange = afterHpChange;
