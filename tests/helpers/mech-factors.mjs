// Mechanic tests set the multipliers shipped config makes neutral in their own fixture rules,
// read from tests/fixtures/mechanics/mech-factors.json.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FACTORS_URL = new URL('../fixtures/mechanics/mech-factors.json', import.meta.url);
const TEXT_ENCODING = 'utf8';
const NOTE_KEY = '$note';
const PATH_SEPARATOR = '.';

export const FIX_CORE_SECTION = 'fixCoreRules';
export const STANCES_SECTION = 'stances';
export const ACTION_COSTS_SECTION = 'actionCosts';

export const MechFactors = Object.freeze(
    JSON.parse(readFileSync(fileURLToPath(FACTORS_URL), TEXT_ENCODING)),
);

function isPlainObject(value)
{
    return value !== null
        && typeof value === 'object'
        && !Array.isArray(value);
}

/** Deep-merges `source` into `target`, copying each nested level it writes; `$note` is skipped. */
export function MergeFactors(target, source)
{
    for (const [key, value] of Object.entries(source))
    {
        if (key === NOTE_KEY)
        {
            continue;
        }
        if (!isPlainObject(value))
        {
            target[key] = value;
            continue;
        }
        const current = isPlainObject(target[key])
            ? { ...target[key] }
            : {};
        target[key] = MergeFactors(current, value);
    }
    return target;
}

/** The named factor groups of one fixture section, in order; an unknown name throws. */
export function FactorGroups(sectionName, names)
{
    const section = MechFactors[sectionName];
    return names.map(name =>
    {
        if (!Object.hasOwn(section, name) || name === NOTE_KEY)
        {
            throw new Error(`mech-factors: unknown ${sectionName} factor "${name}"`);
        }
        return section[name];
    });
}

/** A copy of `rules` (or a new object) with the named groups of one section merged in. */
export function CopyWithFactors(rules, sectionName, names)
{
    const copy = isPlainObject(rules)
        ? structuredClone(rules)
        : {};
    return ApplyFactors(copy, sectionName, names);
}

/** Merges the named groups of one section into `rules` in place and returns it. */
export function ApplyFactors(rules, sectionName, names)
{
    return FactorGroups(sectionName, names).reduce(MergeFactors, rules);
}

/** The fixture value at a dotted path, for tests that name the number they set. */
export function FactorAt(path)
{
    return path.split(PATH_SEPARATOR).reduce((node, key) => node?.[key], MechFactors);
}

/** The stance module factors the fixture lists, as a fresh object to spread into a module. */
export function StanceModuleFactorValues()
{
    return ApplyFactors({}, STANCES_SECTION, MechFactors.stanceModuleGroups);
}
