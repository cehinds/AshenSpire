// The Auto text of an attribute's Tooltip / Sense: one entry per governed stat with its weight.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import { SystemsText } from './kit/systemsText.js';
import { GovernedStats } from './attributeGovernedStats.js';

const SENSE = systemsConfig.attributeDefaults.sense;
const NO_TEXT = '';

function signedWeight(weight)
{
    return weight < 0
        ? String(weight)
        : SENSE.positivePrefix + weight;
}

function entryText(statId, attributeId, rules, statLabels)
{
    return SystemsText(SENSE.templateKey, {
        [SENSE.tokens.weight]: signedWeight(rules[statId][attributeId]),
        [SENSE.tokens.stat]: statLabels[statId] || statId,
    });
}

/** The sense text for the attribute: a line per governed stat, or the default for none. */
export function AutoSenseText({
    attributeId,
    rules,
    statLabels,
})
{
    const governed = GovernedStats(rules, attributeId);
    if (governed.length === 0)
    {
        return attributeMigrationConfig.senseTemplate.replaceAll(
            attributeMigrationConfig.senseIdToken,
            attributeId,
        );
    }
    return governed
        .map(statId => entryText(statId, attributeId, rules, statLabels))
        .join(SENSE.separator);
}

/** The sense the attribute had when last saved, or null when there is none to restore. */
export function SavedSense(baseline, attributeId)
{
    const saved = baseline?.attributes?.find(attribute => attribute.id === attributeId);
    return saved
        ? saved.sense ?? NO_TEXT
        : null;
}
