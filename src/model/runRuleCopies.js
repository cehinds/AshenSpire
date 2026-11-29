// The run-level rule copies a run takes from its game profile at birth, and the same copies
// rebuilt when an old run is moved onto this build's profile (re-pinned) at the load door.
import { ValidLevelRewardRules } from './classLevelBonus.js';
import { IsCanonicalVerifiedProfile } from './verifiedProfiles.js';
import { gameModule } from './gameProfile.js';
import { configuredModule } from './profileModule.js';
import { isConfiguredRun } from './gameProfileRun.js';
import { reactionRulesSnapshot } from '../content/combatCardTraits.js';
import { snapshotRangePolicy } from './combatEngagement.js';
import { fixCoreMechanics } from '../content/generated/fixCoreMechanics.js';
import { createCombatExpansionRuleSnapshot } from './combatExpansionRules.js';

const EXPANDED_COMBAT_VERSION = 2;
const FIX_CORE_VERSION = 1;
const CHAINED_REACTION_RULES_VERSION = 2;
export const PROGRESSION_RULES_VERSION = 1;
const REACTION_RULES_VERSIONS = [
    1,
    2,
];
const PROFILE_RULE_FIELDS = [
    'rangePolicy',
    'reactionRulesVersion',
    'reactionRules',
    'levelRewardRuleSnapshot',
];
const DERIVED_RULE_FIELDS = [
    'derivedStatRuleSnapshot',
    'equipmentProfileRuleSnapshot',
];

// Normalization already established finite, acyclic plain data; preserve -0,
// array holes and every value while creating a fresh graph for the run.
function copyCanonical(value)
{
    if (!value || typeof value !== 'object')
    {
        return value;
    }
    if (Array.isArray(value))
    {
        return value.map(copyCanonical);
    }
    const copy = {};
    for (const key of Object.keys(value))
    {
        copy[key] = copyCanonical(value[key]);
    }
    return copy;
}

function setOrDrop(run, field, value)
{
    if (value === undefined || value === null)
    {
        delete run[field];
        return;
    }
    run[field] = value;
}

// Only factory-made canonical profiles skip native cloning; raw snapshots may carry metadata.
export function RunGameProfile(gameProfile, shareFrozenProfile)
{
    if (!IsCanonicalVerifiedProfile(gameProfile) || !Object.isFrozen(gameProfile))
    {
        return structuredClone(gameProfile);
    }
    return shareFrozenProfile
        ? gameProfile
        : copyCanonical(gameProfile);
}

// A configured profile fights chained reactions exactly when its reactions module allows a chain.
export function ConfiguredReactionRulesVersion(gameProfile)
{
    const reactions = configuredModule({ gameProfile }, 'reactions');
    return reactions && reactions.chainLimit > 0
        ? CHAINED_REACTION_RULES_VERSION
        : null;
}

export function RunRangePolicy(gameProfile, combatExpansionVersion, settings)
{
    const fixCore = gameModule({ gameProfile }, 'effects')?.fixCoreVersion === FIX_CORE_VERSION;
    if (combatExpansionVersion !== EXPANDED_COMBAT_VERSION || !fixCore)
    {
        return undefined;
    }
    const authoredRange = gameProfile.fixCoreRules?.range ?? fixCoreMechanics.range;
    return snapshotRangePolicy(authoredRange, settings);
}

export function RunReactionRules(reactionRulesVersion)
{
    return reactionRulesVersion === CHAINED_REACTION_RULES_VERSION
        ? reactionRulesSnapshot()
        : undefined;
}

export function HasReactionRulesVersion(reactionRulesVersion)
{
    return REACTION_RULES_VERSIONS.includes(reactionRulesVersion);
}

export function RunCombatExpansionRules(combatExpansionVersion)
{
    return combatExpansionVersion === EXPANDED_COMBAT_VERSION
        ? createCombatExpansionRuleSnapshot()
        : undefined;
}

export function RunLevelRewardRules(registries, gameProfile)
{
    const profileSubject = { gameProfile };
    const characterLevels = gameModule(profileSubject, 'progression')?.characterLevels;
    if (!isConfiguredRun(profileSubject) || !characterLevels)
    {
        return null;
    }
    const rewards = registries.balance.levelUp?.characterLevelRewards;
    if (rewards && !ValidLevelRewardRules(rewards))
    {
        throw new Error('Invalid character level-reward rules');
    }
    return rewards
        ? structuredClone(rewards)
        : null;
}

export function RunProgressionRules(registries)
{
    return registries.balance.progression
        ? structuredClone(registries.balance.progression)
        : null;
}

// Moves a loaded run onto this build's profile: the profile and every rule copy it owns are
// replaced; the player's own state stays. Derived-stat rules are dropped for the load to rebuild.
export function RepinRunRules(run, registries, gameProfile, settings)
{
    const reactionRulesVersion = ConfiguredReactionRulesVersion(gameProfile);
    const copies = {
        rangePolicy: RunRangePolicy(gameProfile, run.combatExpansionVersion, settings),
        reactionRulesVersion,
        reactionRules: RunReactionRules(reactionRulesVersion),
        levelRewardRuleSnapshot: RunLevelRewardRules(registries, gameProfile),
    };
    run.startingKitProfileHash = run.startingKitProfileHash || run.gameProfile?.hash;
    run.gameProfile = RunGameProfile(gameProfile, false);
    for (const field of PROFILE_RULE_FIELDS)
    {
        setOrDrop(run, field, copies[field]);
    }
    const combatExpansionRules = RunCombatExpansionRules(run.combatExpansionVersion);
    if (combatExpansionRules)
    {
        run.combatExpansionRules = combatExpansionRules;
    }
    const progressionRules = RunProgressionRules(registries);
    if (progressionRules)
    {
        run.progressionRulesVersion = PROGRESSION_RULES_VERSION;
        run.progressionRuleSnapshot = progressionRules;
        run.classMilestones = run.classMilestones || {};
    }
    for (const field of DERIVED_RULE_FIELDS)
    {
        delete run[field];
    }
}
