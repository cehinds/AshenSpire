// Fixture factors for the mech-c mechanic tests, from tests/fixtures/mechanics/mech-factors.json.
import {
    ApplyFactors,
    FactorAt,
    FIX_CORE_SECTION,
    MergeFactors,
    StanceModuleFactorValues,
} from './mech-factors.mjs';

/** The fixture value at a dotted path, for tests that name the number they set. */
export function MechCFactor(path)
{
    return FactorAt(path);
}

/** Deep-merges the named fixCoreRules groups of the fixture into `rules`. */
export function WithFixCoreFactors(rules, ...groupNames)
{
    return ApplyFactors(rules, FIX_CORE_SECTION, groupNames);
}

/** The fixture's stance module factors, as a fresh object to spread into a stance module. */
export function StanceModuleFactors()
{
    return StanceModuleFactorValues();
}

/** Replaces the fight's frozen game profile with one whose stance module carries the fixture factors. */
// The clone keeps the old profile hash, so a fight that is snapshotted should resolve its own profile.
export function WithStanceModuleFactors(combat, overrides = {})
{
    const profile = combat.gameProfile;
    const stances = MergeFactors(
        MergeFactors({ ...profile.modules.stances }, StanceModuleFactors()),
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
