// Owner 2026-11-28 ships stance and Smash multipliers neutral; mechanic tests set each factor
// in their own fixture rules from tests/fixtures/mechanics/mech-factors.json.
import {
    ACTION_COSTS_SECTION,
    CopyWithFactors,
    FIX_CORE_SECTION,
    STANCES_SECTION,
} from './mech-factors.mjs';

/** A copy of the fix-core rules with the named factors set; the input is not changed. */
export function FixCoreFactorRules(rules, ...names)
{
    return CopyWithFactors(rules, FIX_CORE_SECTION, names);
}

/** A copy of the stance module rules with the named factors set; the input is not changed. */
export function StanceFactorRules(stances, ...names)
{
    return CopyWithFactors(stances, STANCES_SECTION, names);
}

/** A copy of the action-cost tunables with the named factors set; the input is not changed. */
export function ActionCostFactorRules(tunables, ...names)
{
    return CopyWithFactors(tunables, ACTION_COSTS_SECTION, names);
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
