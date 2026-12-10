// src/model/hitStatSums.js — the Precision stat mix and Evasion a fighter brings to a hit roll.

import { fixCoreEnabled } from './fixCoreMechanics.js';
import {
    AttributeHeir,
    PrimaryChannelAttribute,
    RETIRED_WISDOM,
} from './attributeCatalog.js';
import { fixCoreRules } from './fixCoreRulesCache.js';
import {
    CounterBaseEvasion as counterBaseEvasion,
    AttributesOf as attributesOf,
    LevelOf as levelOf,
} from './combatAttributes.js';
import { mechanics } from '../framework/data/mechanics.js';
import { stanceRulesFor } from './stanceRules.js';

const stacks = (entity, id) => Math.max(0, Number(entity?.statuses?.[id]?.stacks) || 0);
function eligiblePreparedEvade(entity) {
  const prepared = entity?.combatEvade;
  return prepared?.charges > 0 && (prepared.expiresOnOwnerCycle == null || (entity.combatOwnerCycle || 0) < prepared.expiresOnOwnerCycle) && (!prepared.whileStatus || stacks(entity, prepared.whileStatus) > 0) ? prepared : null;
}
/** An enemy whose definition supplies no level profile is synthesized at level 1 for scaling elsewhere; the Precision mix counts it as level 0. */
function mixLevel(ctx, entity) {
  const definition = entity?.kind === 'enemy' && entity.enemyId && ctx.registries?.enemies?.has?.(entity.enemyId) ? ctx.registries.enemies.get(entity.enemyId) : null;
  return entity?.kind === 'enemy' && !definition?.levelProfile ? 0 : levelOf(ctx, entity);
}
function attrValueForChannel(ctx, attrs, channelId)
{
  const dynamicId = PrimaryChannelAttribute(channelId, ctx?.registries);
  if (dynamicId && Number.isFinite(Number(attrs?.[dynamicId]))) return Number(attrs[dynamicId]);
  return 0;
}

const mindAttributeId = ctx => AttributeHeir(RETIRED_WISDOM, ctx?.registries);
const mindAttributeValue = (ctx, attrs) => Number(attrs?.[mindAttributeId(ctx)]) || 0;

/** FixCore stat mix: weighted sum of offense/defense/mind attributes + level, weights from `accuracy.precisionWeights`. */
function precisionStatMix(ctx, entity, carrier = null) {
  const wt = fixCoreRules(ctx, entity, carrier).accuracy.precisionWeights, attrs = attributesOf(ctx, entity) || {};
  const dex = attrValueForChannel(ctx, attrs, 'dr');
  const str = attrValueForChannel(ctx, attrs, 'ar');
  // Wisdom and Intelligence share one heir, so it is read once with both weights.
  const mind = mindAttributeValue(ctx, attrs);
  const mindWeight = (wt.wis || 0) + (wt.int || 0);
  return Math.floor(wt.dex * dex + wt.str * str + mindWeight * mind + wt.level * mixLevel(ctx, entity));
}
/** Core 2 Accuracy constants (owner, 2026-10-31): editable data in content/framework/mechanics.json, not the locked FixCore rules. */
const accuracyRules = () => mechanics.accuracy;
function effectiveEvasion(ctx, entity, { evadeDisabled = false, baseEntity = entity } = {}) {
  const prepared = !evadeDisabled && eligiblePreparedEvade(entity);
  if (fixCoreEnabled(ctx)) {
    const dex = attrValueForChannel(ctx, attributesOf(ctx, baseEntity), 'dr');
    // Fixed defense: base + defense-attribute + flat gear + 2 per Evade stack + prepared bonus.
    const acc = accuracyRules(), perStack = acc.evadePerStack;
    return acc.evasionBase + dex + (Number(baseEntity?.baseEvasionBonus) || 0)
      + (evadeDisabled ? 0 : perStack * stacks(entity, 'evade') + (prepared ? Number(prepared.bonus) || 0 : 0));
  }
  const preparedBonus = prepared ? stanceRulesFor(ctx).evasionPerStack + (Number.isFinite(prepared.bonus) ? prepared.bonus : 0) : 0;
  return counterBaseEvasion(ctx, baseEntity) + (evadeDisabled ? 0 : stanceRulesFor(ctx).evasionPerStack * stacks(entity, 'evade') + preparedBonus);
}

export const Stacks = stacks;
export const EligiblePreparedEvade = eligiblePreparedEvade;
export const MixLevel = mixLevel;
export const AttrValueForChannel = attrValueForChannel;
export const MindAttributeId = mindAttributeId;
export const MindAttributeValue = mindAttributeValue;
export const PrecisionStatMix = precisionStatMix;
export const AccuracyRules = accuracyRules;
export const EffectiveEvasion = effectiveEvasion;
