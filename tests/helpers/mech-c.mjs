import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FACTORS_FILE = fileURLToPath(new URL('../fixtures/mech-c-factors.json', import.meta.url));
const NOTE_KEY = '$note';
const TEXT_ENCODING = 'utf8';

const factors = JSON.parse(readFileSync(FACTORS_FILE, TEXT_ENCODING));

function isPlainObject(value)
{
    return value !== null
        && typeof value === 'object'
        && !Array.isArray(value);
}

// Copies each level it writes, so shared or frozen rule objects stay untouched.
function mergeInto(target, source)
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
        target[key] = mergeInto(current, value);
    }
    return target;
}

/** The fixture value at a dotted path, for tests that name the number they set. */
export function MechCFactor(path)
{
    return path.split('.').reduce((node, key) => node?.[key], factors);
}

/** Deep-merges the named fixCoreRules groups of the fixture into `rules`. */
export function WithFixCoreFactors(rules, ...groupNames)
{
    for (const groupName of groupNames)
    {
        const group = factors.fixCoreRules[groupName];
        if (!group)
        {
            throw new Error(`mech-c fixture has no fixCoreRules group "${groupName}"`);
        }
        mergeInto(rules, group);
    }
    return rules;
}

/** The fixture's stance module factors, as a fresh object to spread into a stance module. */
export function StanceModuleFactors()
{
    return mergeInto({}, factors.stanceModule);
}

/** Replaces the fight's frozen game profile with one whose stance module carries the fixture factors. */
// The clone keeps the old profile hash, so a fight that is snapshotted should resolve its own profile.
export function WithStanceModuleFactors(combat, overrides = {})
{
    const profile = combat.gameProfile;
    const stances = mergeInto(
        mergeInto({ ...profile.modules.stances }, factors.stanceModule),
        overrides,
    );
    combat.gameProfile = {
        ...profile,
        modules: {
            ...profile.modules,
            stances,
        },
    };
    return combat;
}
