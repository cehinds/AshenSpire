// Reads every scoring-rule number from live state.scoring, falling back to shipped scoring.json.
// No game scoring number is ever copied into Studio JS or Studio JSON.
import rulesConfig from './scoringRules.json' with { type: 'json' };
import { state } from './studioState.js';
import { shippedScoring } from './studioCore.js';

const ModelField = rulesConfig.model;
const RankField = rulesConfig.rank;
const CardModelField = rulesConfig.cardModel;
const ItemField = rulesConfig.items;
const CountRuleId = rulesConfig.countRules;

function currentScoring(scoring)
{
    return scoring || state.scoring || shippedScoring;
}

/** How many enemies an area card scores against (scoring.model.ENEMIES). */
export function AreaEnemies(scoring)
{
    const table = currentScoring(scoring);
    return table?.model?.[ModelField.enemies] ?? shippedScoring.model[ModelField.enemies];
}

/** Rounds a status is valued over (scoring.model.R). */
export function StatusRounds(scoring)
{
    const table = currentScoring(scoring);
    return table?.model?.[ModelField.rounds] ?? shippedScoring.model[ModelField.rounds];
}

/** Highest rank band (scoring.rank.maxRank). */
export function MaxRank(scoring)
{
    const table = currentScoring(scoring);
    return table?.rank?.[RankField.maxRank] ?? shippedScoring.rank[RankField.maxRank];
}

/** Magic share of a Martial + Magic hybrid card (scoring.cardModel.hybridMagicShare). */
export function HybridMagicShare(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.hybridMagicShare;
    return table?.cardModel?.[field] ?? shippedScoring.cardModel[field];
}

/** Score-chip adjustment note threshold (scoring.cardModel.scoreMatchTolerance). */
export function ScoreMatchTolerance(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.scoreMatchTolerance;
    return table?.cardModel?.[field] ?? shippedScoring.cardModel[field];
}

/** Upper bound for status stacks in the inspector (scoring.cardModel.maxStacks). */
export function MaxStacksLimit(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.maxStacks;
    return table?.cardModel?.[field] ?? shippedScoring.cardModel[field];
}

/** Upper bound for effect amounts in the inspector (scoring.cardModel.maxAmount). */
export function MaxAmountLimit(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.maxAmount;
    return table?.cardModel?.[field] ?? shippedScoring.cardModel[field];
}

/** Shipped fallback weight for effectCount or drawbackCount (scoring[ruleId].weight). */
export function CountRuleFallback(ruleId)
{
    return shippedScoring[ruleId]?.weight;
}

/** Shipped count-rule fallback map keyed by effectCount / drawbackCount. */
export const COUNT_RULE_SHIPPED = Object.freeze({
    [CountRuleId.effectCount]: shippedScoring[CountRuleId.effectCount].weight,
    [CountRuleId.drawbackCount]: shippedScoring[CountRuleId.drawbackCount].weight,
});

/** Tag/upgrade fallback number from scoring.cardModel.tagDefaults[field]. */
export function TagDefault(field, scoring)
{
    const table = currentScoring(scoring);
    const group = CardModelField.tagDefaults;
    return table?.cardModel?.[group]?.[field] ?? shippedScoring.cardModel[group][field];
}

/** Shipped defaults object for an items scoring block (e.g. weaponPoiseDamage, plays, range). */
export function ItemBlockDefaults(block)
{
    return shippedScoring.items?.[block] || {};
}

/** Shipped fallback for a top-level numeric field in scoring.items. */
export function ItemScoringFallback(field)
{
    return shippedScoring.items?.[field];
}

/** Shipped fallback for items.conditionFactor and items.attributeBudgetCost. */
export const ItemFallbackField = Object.freeze(ItemField);
