// Evaluates and validates optional JSON-authored combatScaling rows on derivedStatRules.json.
import { combatScaling as config } from '../content/generated/combatScaling.js';

export const COMBAT_SCALING_ROOT = config.rootField;
export const COMBAT_SCALING_CHANNEL = Object.freeze(config.channels);
export const COMBAT_SCALING_TRANSITION = Object.freeze(config.transitions);

const CHANNEL_LIST = Object.freeze(Object.values(config.channels));
const DEFAULT_LEVEL = config.defaultLevel;
const ZERO = config.zero;
const PATH_SEP = config.pathSeparator;
const PARTIAL = config.partialValidation;
const LENIENT = config.lenientAttributes;

function isPlainObject(value)
{
    return Boolean(value) && value instanceof Object && !Array.isArray(value);
}

/** Validates optional derivedStatRules.combatScaling rows with the caller's validateRule. */
export function ValidateCombatScaling(
    source,
    out,
    opts,
    validateRule,
    reportProblem,
)
{
    const block = source?.[COMBAT_SCALING_ROOT];
    if (block === undefined)
    {
        return;
    }
    if (!isPlainObject(block))
    {
        reportProblem(out, COMBAT_SCALING_ROOT, config.messages.notObject);
        return;
    }
    for (const [channel, row] of Object.entries(block))
    {
        const path = [COMBAT_SCALING_ROOT, channel].join(PATH_SEP);
        if (!CHANNEL_LIST.includes(channel))
        {
            reportProblem(out, path, config.messages.unknownChannel + channel);
        }
        else
        {
            validateRule(out, row, path, opts, PARTIAL);
        }
    }
}

/** Prices a combatScaling channel row through the provided statRowValue reader. */
export function EvaluateCombatScaling(
    statRowValue,
    source,
    channel,
    attributes = {},
    level = DEFAULT_LEVEL,
)
{
    const table = source?.derivedStatRules?.[COMBAT_SCALING_ROOT]
        || source?.registries?.derivedStatRules?.[COMBAT_SCALING_ROOT]
        || source?.[COMBAT_SCALING_ROOT]
        || null;
    const row = table?.[channel];
    if (!isPlainObject(row))
    {
        return ZERO;
    }
    const { value } = statRowValue(row, {
        attributes: attributes || {},
        level: Number.isFinite(level) ? level : DEFAULT_LEVEL,
        statId: channel,
        lenientAttributes: LENIENT,
    });
    return Number.isFinite(value)
        ? value
        : ZERO;
}
