// Owner 2026-11-28 ships stance and Smash multipliers neutral; mechanic tests set each factor
// in their own fixture rules from tests/fixtures/mechanics/mech-a-factors.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FACTORS_URL = new URL('../fixtures/mechanics/mech-a-factors.json', import.meta.url);
const FACTORS_PATH = fileURLToPath(FACTORS_URL);
const NOTE_KEY = '$note';

export const MechAFactors = JSON.parse(readFileSync(FACTORS_PATH, 'utf8'));

function isPlainObject(value)
{
    return value !== null
        && typeof value === 'object'
        && !Array.isArray(value);
}

function mergeFactor(base, factor)
{
    const merged = isPlainObject(base)
        ? { ...base }
        : {};
    for (const [key, value] of Object.entries(factor))
    {
        if (key === NOTE_KEY)
        {
            continue;
        }
        merged[key] = isPlainObject(value)
            ? mergeFactor(merged[key], value)
            : value;
    }
    return merged;
}

function factorGroup(groupName, names)
{
    const group = MechAFactors[groupName];
    return names.map(name =>
    {
        if (!Object.hasOwn(group, name))
        {
            throw new Error(`mech-a: unknown ${groupName} factor "${name}"`);
        }
        return group[name];
    });
}

function mergeFactors(base, groupName, names)
{
    return factorGroup(groupName, names).reduce(mergeFactor, base);
}

/** A copy of the fix-core rules with the named factors set; the input is not changed. */
export function FixCoreFactorRules(rules, ...names)
{
    return mergeFactors(structuredClone(rules), 'fixCoreRules', names);
}

/** A copy of the stance module rules with the named factors set; the input is not changed. */
export function StanceFactorRules(stances, ...names)
{
    return mergeFactors(structuredClone(stances), 'stances', names);
}

/** A copy of the action-cost tunables with the named factors set; the input is not changed. */
export function ActionCostFactorRules(tunables, ...names)
{
    return mergeFactors(structuredClone(tunables), 'actionCosts', names);
}

/** Sets the named factors on a live fight: fix-core rules and its own copy of the stance module. */
export function WithMechAFactors(combat, { fixCore = [], stances = [] } = {})
{
    if (fixCore.length)
    {
        const current = combat.fixCoreRules || combat.gameProfile?.fixCoreRules;
        combat.fixCoreRules = FixCoreFactorRules(current, ...fixCore);
    }
    if (stances.length)
    {
        const profile = structuredClone(combat.gameProfile);
        profile.modules.stances = StanceFactorRules(profile.modules.stances, ...stances);
        combat.gameProfile = profile;
    }
    return combat;
}
