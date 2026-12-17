// Reads every scoring-rule number from live state.scoring, falling back to shipped scoring.json.
// No game scoring number is ever copied into Studio JS or Studio JSON.
import rulesConfig from './scoringRules.json' with { type: 'json' };
import { state } from './studioState.js';
import { shippedScoring } from './studioCore.js';

const ModelField = rulesConfig.model;
const RankField = rulesConfig.rank;
const CardModelField = rulesConfig.cardModel;
const CountRuleId = rulesConfig.countRules;

function currentScoring(scoring)
{
    return scoring || state.scoring || shippedScoring;
}

function ownValue(container, key)
{
    return container && Object.hasOwn(container, key)
        ? container[key]
        : undefined;
}

function finiteOr(candidate, fallback)
{
    return Number.isFinite(candidate)
        ? candidate
        : fallback;
}

function positiveOr(candidate, fallback)
{
    return Number.isFinite(candidate) && candidate > 0
        ? candidate
        : fallback;
}

/** How many enemies an area card scores against (scoring.model.ENEMIES). */
export function AreaEnemies(scoring)
{
    const table = currentScoring(scoring);
    const field = ModelField.enemies;
    return positiveOr(ownValue(table?.model, field), shippedScoring.model[field]);
}

/** Rounds a status is valued over (scoring.model.R). */
export function StatusRounds(scoring)
{
    const table = currentScoring(scoring);
    const field = ModelField.rounds;
    return positiveOr(ownValue(table?.model, field), shippedScoring.model[field]);
}

/** Highest rank band (scoring.rank.maxRank). */
export function MaxRank(scoring)
{
    const table = currentScoring(scoring);
    const field = RankField.maxRank;
    return positiveOr(ownValue(table?.rank, field), shippedScoring.rank[field]);
}

/** Magic share of a Martial + Magic hybrid card (scoring.cardModel.hybridMagicShare). */
export function HybridMagicShare(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.hybridMagicShare;
    return finiteOr(ownValue(table?.cardModel, field), shippedScoring.cardModel[field]);
}

/** Score-chip adjustment note threshold (scoring.cardModel.scoreMatchTolerance). */
export function ScoreMatchTolerance(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.scoreMatchTolerance;
    const candidate = ownValue(table?.cardModel, field);
    return Number.isFinite(candidate) && candidate >= 0
        ? candidate
        : shippedScoring.cardModel[field];
}

/** Upper bound for status stacks in the inspector (scoring.cardModel.maxStacks). */
export function MaxStacksLimit(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.maxStacks;
    return positiveOr(ownValue(table?.cardModel, field), shippedScoring.cardModel[field]);
}

/** Upper bound for effect amounts in the inspector (scoring.cardModel.maxAmount). */
export function MaxAmountLimit(scoring)
{
    const table = currentScoring(scoring);
    const field = CardModelField.maxAmount;
    return positiveOr(ownValue(table?.cardModel, field), shippedScoring.cardModel[field]);
}

/** Shipped fallback weight for effectCount or drawbackCount (scoring[ruleId].weight). */
export function CountRuleFallback(ruleId)
{
    return ownValue(shippedScoring, ruleId)?.weight;
}

/** Shipped count-rule fallback map keyed by effectCount / drawbackCount. */
export const COUNT_RULE_SHIPPED = Object.freeze({
    [CountRuleId.effectCount]: shippedScoring[CountRuleId.effectCount].weight,
    [CountRuleId.drawbackCount]: shippedScoring[CountRuleId.drawbackCount].weight,
});

/** Tag/upgrade fallback number from scoring.cardModel.tagDefaults[field]. */
export function TagDefault(field, scoring)
{
    const group = CardModelField.tagDefaults;
    const fallback = ownValue(shippedScoring.cardModel[group], field);
    if (fallback === undefined)
    {
        return undefined;
    }
    const table = currentScoring(scoring);
    return finiteOr(ownValue(table?.cardModel?.[group], field), fallback);
}

/** Shallow copy of shipped defaults for an items scoring block (e.g. weaponPoiseDamage, plays). */
export function ItemBlockDefaults(block)
{
    const entry = ownValue(shippedScoring.items, block);
    return entry && typeof entry === typeof shippedScoring
        ? { ...entry }
        : {};
}

/** Shipped fallback for a top-level numeric field in scoring.items. */
export function ItemScoringFallback(field)
{
    return ownValue(shippedScoring.items, field);
}
