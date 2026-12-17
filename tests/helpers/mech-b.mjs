// Fixture rules for the mech-b mechanic tests: each sets the factor it tests (shipped reads 1).
import { ApplyFactors, FIX_CORE_SECTION, STANCES_SECTION } from './mech-factors.mjs';

const STANCES_MODULE = 'stances';
const IDLE_WEAKNESS = 'idleWeakness';
const SAME_STANCE = 'sameStance';
const STANCE_ADVANTAGE = 'stanceAdvantage';
const DEFENSE_MITIGATION = 'defenseMitigation';

function stanceGroup(name)
{
    return ApplyFactors({}, STANCES_SECTION, [name]);
}

/** Gives an Idle target (no stance) its x1.25 weakness to every hit. */
export function WithIdleWeakness(rules)
{
    return ApplyFactors(rules, FIX_CORE_SECTION, [IDLE_WEAKNESS]);
}

/** Gives a move played in the stance its actor already holds its x1.25 effectiveness. */
export function WithSameStanceBonus(rules)
{
    return ApplyFactors(rules, FIX_CORE_SECTION, [SAME_STANCE]);
}

/** Copies the combat's game profile with `overrides` merged into its stances module. */
export function WithStanceModule(combat, overrides)
{
    const profile = combat.gameProfile;
    const stances = profile.modules[STANCES_MODULE];
    combat.gameProfile = {
        ...profile,
        modules: {
            ...profile.modules,
            [STANCES_MODULE]: {
                ...stances,
                ...overrides,
            },
        },
    };
    return combat;
}

/** Gives a winning offensive stance its x1.25 advantage. */
export function WithStanceAdvantage(combat)
{
    return WithStanceModule(combat, stanceGroup(STANCE_ADVANTAGE));
}

/** Lets a winning defensive stance take 25% off the hit it beats. */
export function WithDefenseMitigation(combat)
{
    return WithStanceModule(combat, stanceGroup(DEFENSE_MITIGATION));
}

/** The worked Counter hit: the attacker's held-stance bonus, less the Counter's 25%. */
export function WithWorkedCounterHit(combat)
{
    WithSameStanceBonus(combat.fixCoreRules);
    return WithDefenseMitigation(combat);
}
