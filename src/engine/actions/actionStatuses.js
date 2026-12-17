// src/engine/actions/actionStatuses.js — the statuses module's grant sums.

import { GearGainBonus } from '../gearReceipt.js';
import { fixCoreEnabled } from '../../model/fixCoreMechanics.js';
import { HoldsManeuver, COUNTER_MANEUVER } from '../../model/stanceTriangle.js';
import { FluxScale } from '../elementFlux.js';
import { CounterStackGrant } from '../guardStacks.js';
import { stanceRulesFor } from '../../model/stanceRules.js';
import * as Expanded from '../combatExpansionActions.js';
import { ResolveTargets as resolveTargets } from './actionTargets.js';


function spellAuthoredStatusBonus(ctx, action, authored) {
  if (ctx.combatExpansionVersion !== 2 || !action.card || (!action.meta?.expansionGroup && !action.meta?.expansionAuthoredAction) || action.meta?.stanceEntry || !(authored > 0)) return 0;
  const stance = action.source?.combatStance;
  const eligible = ['casting', 'spell'].includes(stance?.maneuver)
    || HoldsManeuver(ctx, stance, COUNTER_MANEUVER) && stance?.camp === 'spell';
  return eligible ? stanceRulesFor(ctx).spellStatusStacks : 0;
}

function plannedStatusTargets(ctx, action, eff) {
  const refs = action.meta?.expansionTargets?.[action.meta.statusTargetCursor || 0];
  if (!refs) return resolveTargets(ctx, action, eff.target);
  action.meta.statusTargetCursor = (action.meta.statusTargetCursor || 0) + 1;
  return refs.map(ref => Expanded.expansionEntity(ctx, ref)).filter(entity => Expanded.expansionTargetPresent(ctx, entity)
    && !action.meta?.expansionGroup?.targets[ctx.playerIdForEntity?.(entity) || entity.id]?.receipt?.avoided);
}

// Counter and Reflect stacks (owner 2026-10-31, SPEC §17) are host ops outside the portable opcode catalogue
// (engine/runtime/ops.json), so they dispatch here, not through runOpcode's switch. Returns true when it handled eff.op.
/** The authored status grant before target resistance: shared by a card preview and the landed opcode. */
function ComputeStatusGrant(ctx, action, eff, target, base) {
  const authored = base + (base > 0 && eff.status === 'evade' && !eff.noGainBonus ? GearGainBonus(target, 'evade') : 0);
  return FluxScale(ctx, action.source, action.card, authored + spellAuthoredStatusBonus(ctx, action, authored) + (action.meta?.abilityChargeBuildup || 0));
}

/**
 * The Counter stacks one Counter play grants a holder, summed the way live play grants them: the card's own base grant (the synthetic
 * `gainCounterStacks` the armed Counter adds; 0 under the Block-as-stacks rule) plus every authored `gainCounterStacks` with an explicit
 * amount (the fx:counter upgrade), each given Mail's gain bonus unless it opts out. `effects` are the card's prepared effects and
 * `amountOf(effect)` reads an authored amount; the quote and the landed opcode below must agree.
 */
function CounterStacksGranted(ctx, card, holder, effects = [], amountOf = effect => Number(effect.amount) || 0) {
  if (!fixCoreEnabled(ctx)) return 0;
  const bonus = GearGainBonus(holder, 'counter');
  const base = CounterStackGrant(ctx, card);
  let total = base > 0 ? base + bonus : 0;
  for (const effect of effects) {
    if (effect.op !== 'gainCounterStacks' || effect.amount === undefined || !['self', 'owner'].includes(effect.target)) continue;
    const gained = amountOf(effect);
    total += gained > 0 && !effect.noGainBonus ? gained + bonus : Math.max(0, gained);
  }
  return total;
}

export const SpellAuthoredStatusBonus = spellAuthoredStatusBonus;
export const PlannedStatusTargets = plannedStatusTargets;
export { ComputeStatusGrant };
export { CounterStacksGranted };
