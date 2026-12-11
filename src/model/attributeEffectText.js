// What one point of an attribute really buys, read from the live rules so a description never
// claims an effect the rules do not give. Wording lives in attributeMigrationConfig.json (effectText).
import { attributeMigrationConfig } from '../content/generated/attributeMigrationConfig.js';
import { ActiveDerivedStatTable } from './attributeCatalog.js';
import {
    COMBAT_SCALING_CHANNEL,
    COMBAT_SCALING_ROOT,
} from './combatScaling.js';
import { ruleWeights } from './derivedStats.js';
import {
    CombatRatingsEnabled,
    PoiseEnabled,
} from './simpleCombatFlags.js';

const config = attributeMigrationConfig.effectText;
const GATE_READERS = Object.freeze({
    combatRatings: CombatRatingsEnabled,
    poise: PoiseEnabled,
});
const FLAVOUR_TOKEN = '{flavour}';
const EFFECTS_TOKEN = '{effects}';
const AMOUNT_TOKEN = '{amount}';
const STAT_TOKEN = '{stat}';
const POINTS_TOKEN = '{points}';
const NEGATIVE_SIGN = '-';
const NO_TEXT = '';

function isGateOpen(statId, source)
{
    const gate = config.ruleGates[statId];

    return !gate || GATE_READERS[gate](source);
}

function signed(amount)
{
    return amount < 0
        ? NEGATIVE_SIGN + Math.abs(amount)
        : config.positivePrefix + amount;
}

function isWhole(value)
{
    return Math.abs(value - Math.round(value)) < config.wholeTolerance;
}

function effectText(statLabel, weight)
{
    const inverse = 1 / Math.abs(weight);
    const isFraction = Math.abs(weight) < 1 && isWhole(inverse);
    if (!isFraction)
    {
        return config.everyPoint
            .replace(AMOUNT_TOKEN, signed(weight))
            .replace(STAT_TOKEN, statLabel);
    }

    return config.everyPoints
        .replace(AMOUNT_TOKEN, signed(Math.sign(weight)))
        .replace(STAT_TOKEN, statLabel)
        .replace(POINTS_TOKEN, String(Math.round(inverse)));
}

function weightOf(row, attributeId)
{
    if (row?.enabled === false)
    {
        return 0;
    }
    const found = ruleWeights(row).find(([id]) => id === attributeId);

    return found
        ? found[1]
        : 0;
}

function labelOf(table, statId)
{
    return table.presentation?.[statId]?.label ?? statId;
}

function statEffects(table, attributeId, source)
{
    return Object.entries(table.rules ?? {})
        .filter(([statId]) => !config.ignoredStats.includes(statId))
        .filter(([statId]) => isGateOpen(statId, source))
        .map(([statId, row]) => [labelOf(table, statId), weightOf(row, attributeId)])
        .filter(([, weight]) => weight !== 0)
        .map(([label, weight]) => effectText(label, weight));
}

function scalingEffects(table, attributeId)
{
    return Object.values(COMBAT_SCALING_CHANNEL)
        .map((channel) => [config.scalingLabels[channel] ?? channel, weightOf(
            table[COMBAT_SCALING_ROOT]?.[channel],
            attributeId,
        )])
        .filter(([, weight]) => weight !== 0)
        .map(([label, weight]) => effectText(label, weight));
}

/**
 * The per-point effects an attribute has right now.
 * @param {string} attributeId The attribute.
 * @param {object} source Registries, a run or a fight: holds the rules table and the profile.
 * @returns {string[]} One phrase per active effect; empty when the rules give it none.
 */
export function AttributeEffects(attributeId, source = null)
{
    const table = ActiveDerivedStatTable(source);

    return [
        ...statEffects(table, attributeId, source),
        ...scalingEffects(table, attributeId),
    ];
}

/**
 * The description of an attribute: its authored flavour plus what the live rules give.
 * @param {object} attribute The attribute row (its `sense` is the flavour).
 * @param {object} source Registries, a run or a fight.
 * @returns {string} The flavour alone when the rules give no effect.
 */
export function AttributeSenseLine(attribute, source = null)
{
    const flavour = String(attribute?.sense ?? NO_TEXT).trim();
    const effects = AttributeEffects(attribute?.id, source);
    if (effects.length === 0)
    {
        return flavour;
    }

    return config.withEffects
        .replace(FLAVOUR_TOKEN, flavour)
        .replace(EFFECTS_TOKEN, effects.join(config.effectSeparator))
        .trim();
}
