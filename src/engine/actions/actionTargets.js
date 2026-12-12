// src/engine/actions/actionTargets.js — who an action hits and the numbers its formulas read.

import * as RangeLineage from '../combatRangeLineage.js';
import { evadeStackGain } from '../stanceHit.js';
import { weaponDamageBasis } from '../cardBehavior.js';
import {
    evaluate,
    evaluateRaw,
    isFormula,
} from '../../model/formulas.js';
import * as Expanded from '../combatExpansionActions.js';
import { ChainLength } from '../playChain.js';


// ---------------------------------------------------------------------------
// Target + amount resolution
// ---------------------------------------------------------------------------

function livingEnemies(ctx) {
  return (ctx.enemies || []).filter((e) => e.alive);
}

/**
 * resolveTargets(ctx, action, targetSpec) → entity array for one application.
 * Closed target set (SPEC §3.4): self | enemy | allEnemies | randomEnemy | otherEnemy |
 * player | owner. An omitted target falls back to the action's contextual
 * target, then its source.
 */
function resolveTargets(ctx, action, targetSpec) {
  const committedRangeTargets=RangeLineage.rangeTargetsFor(ctx,action);
  if(committedRangeTargets)return committedRangeTargets;
  const group = action.meta?.expansionGroup;
  const generic = !['damage', 'applyStatus', 'buildup'].includes(action.effect?.op);
  const refs = group?.begun && generic ? action.meta?.expansionTargets?.[action.meta?.expansionExecutionRepeat || 0] : null;
  const targets = refs ? refs.map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity => Expanded.expansionTargetPresent(ctx, entity))
    : resolveRawTargets(ctx, action, targetSpec);
  const eligible=targets.filter(entity => !group?.targets?.[ctx.playerIdForEntity?.(entity) || entity.id]?.receipt?.avoided);
  return targetSpec==='allEnemies' && action.card?.targetLimit !== undefined ? eligible.slice(0,Math.max(0,evalNum(ctx,action,action.card.targetLimit,eligible.length))) : eligible;
}

// A target named in combatRules.eventTargets is whoever the firing event's field names.
function eventTargets(ctx, action, field) {
  const entityId = action.meta?.event?.[field];
  return [[ctx.player, ...ctx.enemies].find(entity => entity.id === entityId)].filter(Boolean);
}

function resolveRawTargets(ctx, action, targetSpec) {
  const eventField = ctx.registries.balance.combatRules.eventTargets[targetSpec];
  if (eventField) return eventTargets(ctx, action, eventField);
  switch (targetSpec) {
    case undefined:
    case null:
      return [action.target || action.source].filter(Boolean);
    case 'self':
      return [action.source].filter(Boolean);
    case 'owner':
      return [action.owner || action.source].filter(Boolean);
    case 'player':
      return [ctx.player].filter(Boolean);
    case 'enemy': {
      if (action.target && action.target.kind === 'enemy' && action.target.alive) return [action.target];
      if (action.source && action.source.kind === 'enemy') return [ctx.player].filter(Boolean);
      const living = livingEnemies(ctx);
      return living.length ? [living[0]] : [];
    }
    case 'allEnemies':
      return livingEnemies(ctx);
    case 'otherEnemies': {
      // Every living enemy but the one the firing event names (and the
      // action's own target): a break's ripple reaches the others.
      const named = action.meta && action.meta.event ? action.meta.event.targetId : null;
      return livingEnemies(ctx).filter((e) => e !== action.target && e.id !== named);
    }
    case 'otherEnemy': {
      // One living enemy other than the action's target (the upgrade's second target at half damage); none when the target fights alone.
      const other = livingEnemies(ctx).find((e) => e !== action.target);
      return other ? [other] : [];
    }
    case 'randomEnemy': {
      const living = livingEnemies(ctx);
      return living.length ? [ctx.rng.pick('misc', living)] : [];
    }
    // Owner 2026-11-17: there are no ally mechanics yet, so in a solo fight an ally effect reaches no one (it used to fall back to the
    // player). A saved deck that still holds an ally card plays it safely: its ally part does nothing, its own parts still apply.
    case 'allAllies':
      return ctx.players ? [...ctx.players.values()].filter(p=>p.connected && p.entity.alive).map(p=>p.entity) : [];
    case 'ally': {
      // Co-op: the explicitly aimed living teammate. Solo, or no teammate picked: no one (owner, 2026-11-17).
      const t = action.target;
      if (t && t.kind === 'player' && t !== action.source && t.alive) return [t];
      return [];
    }
    default:
      throw new Error(`Unknown effect target '${targetSpec}'`);
  }
}

/** Formula evaluation context for an action (SPEC §3.5). */
function formulaCtxFor(ctx, action, primaryTarget) {
  const meta = action.meta || {};
  return {
    entities: {
      self: action.source || null,
      owner: action.owner || action.source || null,
      target: primaryTarget || action.target || null,
      enemy: primaryTarget || action.target || null,
      player: ctx.player || null,
      allEnemies: livingEnemies(ctx),
    },
    weaponDamage:weaponDamageBasis(ctx,action.source),cardId: action.card?.cardId, metricsBefore:meta.abilityBefore, manaSpent:meta.manaSpent || 0, staminaSpent:meta.staminaSpent || 0,
    evadeStackGain: evadeStackGain(ctx, action.source, action.card),
    energySpent: meta.energySpent != null ? meta.energySpent : 0,
    cardsPlayedThisTurn: ctx.player ? ctx.player.counters.cardsPlayedThisTurn : 0,
    cardsInHand: ctx.piles?.hand?.length ?? 0,
    chainRun: (family, value) => ChainLength(
      ctx,
      action.owner || action.source,
      action.card?.authoredTags ?? action.card?.tags ?? action.meta?.event?.cardTags,
      family,
      value,
    ),
  };
}

function evalNum(ctx, action, value, dflt, target) {
  if (value === undefined) return dflt;
  let v;
  if (typeof value === 'number') v = Math.floor(value);
  else if (isFormula(value)) v = evaluate(value, formulaCtxFor(ctx, action, target));
  else throw new Error(`Expected number or formula, got ${JSON.stringify(value)}`);
  // Generic amount scaling (e.g. flaskPowerMult): rounded up per SPEC §5.4.
  const mult = action.meta && action.meta.amountMult;
  if (typeof mult === 'number' && mult !== 1) v = Math.ceil(v * mult);
  return v;
}

// The unfloored amount, for the one caller that multiplies before flooring
// (the heal under ctx.healMult). The generic amount scaling applies as above.
function evalRaw(ctx, action, value, dflt, target) {
  if (value === undefined) return dflt;
  let v;
  if (typeof value === 'number') v = value;
  else if (isFormula(value)) v = evaluateRaw(value, formulaCtxFor(ctx, action, target));
  else throw new Error(`Expected number or formula, got ${JSON.stringify(value)}`);
  const mult = action.meta && action.meta.amountMult;
  if (typeof mult === 'number' && mult !== 1) v = Math.ceil(v * mult);
  return v;
}

/** A formula amount read for a modifier: `owner` is the one hitting, `card` the move or card played. */
export function EvalModifierAmount(ctx, amount, { owner, target, card, cardTags })
{
  const action = { source: owner, owner, card, meta: { event: { cardTags } } };
  return evalNum(ctx, action, amount, 0, target);
}

export const LivingEnemies = livingEnemies;
export const ResolveTargets = resolveTargets;
export const FormulaCtxFor = formulaCtxFor;
export const EvalNum = evalNum;
export const EvalRaw = evalRaw;
