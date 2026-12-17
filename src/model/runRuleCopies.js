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
import { classMilestoneProblems } from './classMilestones.js';
import { LevelRewardChanges } from './levelRewardsEarned.js';
import {
    REPIN_CHOICES,
    REPIN_RULE_GROUP_IDS,
    REPIN_TODAY,
} from './saveUpgradeRules.js';

export { REPIN_RULE_GROUP_IDS, REPIN_TODAY };

const EXPANDED_COMBAT_VERSION = 2;
const FIX_CORE_VERSION = 1;
const CHAINED_REACTION_RULES_VERSION = 2;
export const PROGRESSION_RULES_VERSION = 1;
const REACTION_RULES_VERSIONS = [
    1,
    2,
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

const NO_RULES_TODAY = "today's profile has none";
const EARNED_CHANGES = "today's rules would change what the run earned";

// Why today's level rewards cannot replace the run's, or null when they can.
function levelRewardsKept(subject, copies)
{
    const rules = copies.levelRewardRuleSnapshot;
    if (!rules)
    {
        return NO_RULES_TODAY;
    }
    const changed = LevelRewardChanges(
        subject.run,
        subject.run.levelRewardRuleSnapshot,
        rules,
    );
    return changed.length > 0
        ? `${EARNED_CHANGES}: ${changed}`
        : null;
}

// Why today's progression cannot replace the run's, or null when its earned receipts still fit.
function progressionKept(subject, copies)
{
    const rules = copies.progressionRuleSnapshot;
    if (!rules)
    {
        return NO_RULES_TODAY;
    }
    const before = new Set(classMilestoneProblems(subject.run));
    const after = classMilestoneProblems({
        ...subject.run,
        progressionRuleSnapshot: rules,
    });
    const added = after.filter((problem) => !before.has(problem));
    return added.length > 0
        ? `${EARNED_CHANGES}: ${added}`
        : null;
}

// Groups whose copies check what the run earned; a failing check keeps the run's own copy.
const REPIN_GROUP_GUARDS = {
    progression: progressionKept,
    levelRewards: levelRewardsKept,
};

// Each re-pin rule group (balance.saveUpgrades.ruleGroups) and the run copies it rebuilds.
// An undefined copy drops the field; a dropped derived snapshot is rebuilt on load.
const REPIN_RULE_GROUPS = {
    rangePolicy: (subject) =>
    {
        return {
            rangePolicy: RunRangePolicy(
                subject.gameProfile,
                subject.run.combatExpansionVersion,
                subject.settings,
            ),
        };
    },
    reactionRules: (subject) =>
    {
        const reactionRulesVersion = ConfiguredReactionRulesVersion(subject.gameProfile);
        return {
            reactionRulesVersion,
            reactionRules: RunReactionRules(reactionRulesVersion),
        };
    },
    combatExpansionRules: (subject) =>
    {
        const rules = RunCombatExpansionRules(subject.run.combatExpansionVersion);
        return rules
            ? { combatExpansionRules: rules }
            : {};
    },
    derivedStats: () =>
    {
        return { derivedStatRuleSnapshot: undefined };
    },
    equipmentProfiles: () =>
    {
        return { equipmentProfileRuleSnapshot: undefined };
    },
    progression: (subject) =>
    {
        return subject.run.progressionRuleSnapshot
            ? { progressionRuleSnapshot: RunProgressionRules(subject.registries) }
            : {};
    },
    levelRewards: (subject) =>
    {
        if (!subject.run.levelRewardRuleSnapshot)
        {
            return {};
        }
        const rules = RunLevelRewardRules(subject.registries, subject.gameProfile);
        return { levelRewardRuleSnapshot: rules };
    },
};

// The rebuild table and the policy's group list are one list; a mismatch is a build mistake.
if (Object.keys(REPIN_RULE_GROUPS).join() !== REPIN_RULE_GROUP_IDS.join())
{
    throw new Error('runRuleCopies: REPIN_RULE_GROUPS must match REPIN_RULE_GROUP_IDS');
}

/** Whether old runs move onto today's profile at all (balance.saveUpgrades.repinOldRuns). */
export function RepinsOldRuns(saveUpgrades)
{
    return saveUpgrades?.repinOldRuns === true;
}

function groupKeptReason(
    groupId,
    subject,
    groupCopies,
)
{
    const guard = REPIN_GROUP_GUARDS[groupId];
    if (!guard || Object.keys(groupCopies).length === 0)
    {
        return null;
    }
    return guard(subject, groupCopies);
}

// An onLoad the policy check would flag refuses the re-pin rather than quietly keeping.
function takesToday(saveUpgrades, groupId)
{
    const onLoad = saveUpgrades?.ruleGroups?.[groupId]?.onLoad;
    if (!REPIN_CHOICES.includes(onLoad))
    {
        throw new Error(`Old-run policy: rule group ${groupId} has no valid onLoad choice`);
    }
    return onLoad === REPIN_TODAY;
}

// Moves a loaded run onto this build's profile and keeps the player's state.
// Each group takes today's copy or keeps its own; returns the groups kept because of earnings.
export function RepinRunRules(
    run,
    registries,
    settings,
    saveUpgrades,
)
{
    const gameProfile = registries.gameProfile;
    const subject = {
        run,
        registries,
        gameProfile,
        settings,
    };
    const copies = {};
    const kept = [];
    for (const [groupId, rebuild] of Object.entries(REPIN_RULE_GROUPS))
    {
        if (!takesToday(saveUpgrades, groupId))
        {
            continue;
        }
        const groupCopies = rebuild(subject);
        const reason = groupKeptReason(
            groupId,
            subject,
            groupCopies,
        );
        if (reason)
        {
            kept.push({
                groupId,
                reason,
            });
            continue;
        }
        Object.assign(copies, groupCopies);
    }
    run.startingKitProfileHash = run.startingKitProfileHash || run.gameProfile?.hash;
    run.gameProfile = RunGameProfile(gameProfile, false);
    for (const [field, value] of Object.entries(copies))
    {
        setOrDrop(
            run,
            field,
            value,
        );
    }
    return kept;
}
