// The Simple Combat switches (docs/design/SIMPLE-COMBAT-PLAN.md): one reader per mechanic that a
// profile may turn off. A missing module or setting keeps today's rule, so tests without a profile
// and saved fights play exactly as before.
import { PerLevelGrowthOn } from '../../engine/kernel/levelGrowth.js';
import { RawGameModule, SubjectProfile } from './profileSubject.js';
import { simpleCombatFlags as config } from '../content/generated/simpleCombatFlags.js';

const { modules: MODULES, settings: SETTINGS, values: VALUES } = config;

export const ENEMY_MODULE = MODULES.enemies;
export const UPGRADE_MODE_ROLLED = VALUES.upgradeRolled;
export const UPGRADE_MODE_AUTHORED = VALUES.upgradeAuthored;
export const ENEMY_TURN_SP_POOL = VALUES.enemySpPool;
export const ENEMY_TURN_SINGLE = VALUES.enemySingle;
export const STANCE_RULESET_MANEUVERS = VALUES.stanceManeuvers;
export const STANCE_RULESET_TRIANGLE = VALUES.stanceTriangle;
export const POISE_RATING_ID = SETTINGS.poise;
export const CONTENT_KEYS = Object.freeze(config.contentKeys);

function settingOf(subject, moduleId, settingId)
{
    const settings = RawGameModule(subject, moduleId);
    return settings
        ? settings[settingId]
        : undefined;
}

// Only an explicit false turns a switch off.
function switchOn(subject, moduleId, settingId)
{
    return settingOf(subject, moduleId, settingId) !== false;
}

/** Whether Poise pools fill, absorb and break (stagger.poise). */
export function PoiseEnabled(subject)
{
    return switchOn(subject, MODULES.stagger, SETTINGS.poise);
}

/** Whether combat ratings (AR, DR, PR, Ward) apply (stats.combatRatings). */
export function CombatRatingsEnabled(subject)
{
    return switchOn(subject, MODULES.stats, SETTINGS.combatRatings);
}

/** Whether each stance's built-in bonus applies (stances.builtInBenefits). */
export function StanceBenefitsEnabled(subject)
{
    return switchOn(subject, MODULES.stances, SETTINGS.builtInBenefits);
}

/** Whether playing into the stance already held cuts the cost and raises the effect. */
export function SameStanceDiscountEnabled(subject)
{
    return switchOn(subject, MODULES.stances, SETTINGS.sameStanceDiscount);
}

/** Whether a card upgrade is only its hand-authored `upgrade` block (progression.upgradeMode). */
export function AuthoredUpgradesOnly(subject)
{
    return settingOf(subject, MODULES.progression, SETTINGS.upgradeMode) === UPGRADE_MODE_AUTHORED;
}

/** Whether an enemy plans and plays one move a turn instead of spending its SP pool. */
export function SingleEnemyAction(subject)
{
    return settingOf(subject, MODULES.enemies, SETTINGS.turnActions) === ENEMY_TURN_SINGLE;
}

/** Which stance rules play (stances.ruleset): only an explicit triangle leaves the maneuvers. */
export function StanceRuleset(subject)
{
    return settingOf(subject, MODULES.stances, SETTINGS.ruleset) === STANCE_RULESET_TRIANGLE
        ? STANCE_RULESET_TRIANGLE
        : STANCE_RULESET_MANEUVERS;
}

/** The stances.triangle block while the triangle plays, else null (also with no block). */
export function TriangleRules(subject)
{
    if (StanceRuleset(subject) !== STANCE_RULESET_TRIANGLE)
    {
        return null;
    }
    return settingOf(subject, MODULES.stances, SETTINGS.triangle) || null;
}

/** Whether per-level growth applies to players and enemies (the one read of that switch). */
export function PerLevelGrowthEnabled(subject)
{
    return PerLevelGrowthOn(SubjectProfile(subject)?.modules);
}
