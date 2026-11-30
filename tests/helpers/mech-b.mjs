// Fixture rules for the mech-b mechanic tests: each sets the factor it tests (shipped reads 1).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FACTORS_PATH = fileURLToPath(new URL('./mech-b-factors.json', import.meta.url));
const STANCES_MODULE = 'stances';

export const MechBFactors = Object.freeze(JSON.parse(readFileSync(FACTORS_PATH, 'utf8')));

/** Gives an Idle target (no stance) its x1.25 weakness to every hit. */
export function WithIdleWeakness(rules)
{
    const neutral = rules.stanceBenefits.neutral;
    rules.stanceBenefits.neutral = {
        ...neutral,
        damageTakenMultiplier: MechBFactors.idleDamageTakenMultiplier,
    };
    return rules;
}

/** Gives a move played in the stance its actor already holds its x1.25 effectiveness. */
export function WithSameStanceBonus(rules)
{
    rules.stance = {
        ...rules.stance,
        effectivenessMultiplier: MechBFactors.sameStanceEffectivenessMultiplier,
    };
    return rules;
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
    return WithStanceModule(combat, {
        advantageMultiplier: MechBFactors.stanceAdvantageMultiplier,
    });
}

/** Lets a winning defensive stance take 25% off the hit it beats. */
export function WithDefenseMitigation(combat)
{
    return WithStanceModule(combat, { defenseMitigation: MechBFactors.defenseMitigation });
}

/** The worked Counter hit: the attacker's held-stance bonus, less the Counter's 25%. */
export function WithWorkedCounterHit(combat)
{
    WithSameStanceBonus(combat.fixCoreRules);
    return WithDefenseMitigation(combat);
}
