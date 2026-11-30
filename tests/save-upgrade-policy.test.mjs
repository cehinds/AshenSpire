// The old-run policy (balance.saveUpgrades) picks which rule groups a moved run takes from today.
// Tests load a fixture policy, so an owner edit in Studio's Saves section never breaks them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameDigest } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import {
    createMemoryStorage,
    createSaveManager,
    runKey,
} from '../src/engine/save.js';
import { LoadSavedRunContext } from '../src/engine/savedRunContext.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
    validateGameProfileSnapshot,
} from '../src/model/gameProfile.js';
import { LevelRewardChanges } from '../src/model/levelRewardsEarned.js';
import { awardLevelXp, xpToNext } from '../src/model/levelup.js';
import { createRegistries } from '../src/model/registries.js';
import { RepinRunRules } from '../src/model/runRuleCopies.js';
import {
    REPIN_KEEP,
    REPIN_RULE_GROUP_IDS,
    REPIN_TODAY,
    SAVE_UPGRADE_PROBLEMS,
    SaveUpgradeProblems,
} from '../src/model/saveUpgradeRules.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';

const SLOT = 1;
const SEED = 611;
const CLASS_ID = 'reaver';
const STRIKE_ID = 'core.strike';
const OLD_STRIKE_STEP = 3;
const RANGE_GROUP = 'rangePolicy';
const PROGRESSION_GROUP = 'progression';
const LEVEL_REWARDS_GROUP = 'levelRewards';
const CLASS_BONUS_POINTS = 'classBonusPoints';
const CLASS_TRACK = `class:${CLASS_ID}`;
const UNKNOWN_GROUP = 'unknownGroup';
const FIRST_LEVEL = 1;
const EARNED_CADENCE = /earned cadence/;
const TEXT_ENCODING = 'utf8';
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DEFAULT_POLICY = readFixture('save-upgrades-default.json');
const CASES = readFixture('save-upgrade-policy-cases.json');
const shippedPolicy = contentBundle.balance.saveUpgrades;
const todaysLevelRewards = contentBundle.balance.levelUp.characterLevelRewards;
const current = resolveGameProfile('default');

function readFixture(name)
{
    return JSON.parse(readFileSync(join(FIXTURES, name), TEXT_ENCODING));
}

function registriesFor(profile)
{
    const authored = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(authored), profile);
}

// The profile an older build resolved: today's, with a harder Strike.
function oldCatalogProfile()
{
    const profile = structuredClone(current);
    const strike = profile.content.cards.find((card) => card.id === STRIKE_ID);
    strike.effects[0].amount += OLD_STRIKE_STEP;
    delete profile.hash;
    profile.hash = gameDigest(profile);
    return validateGameProfileSnapshot(profile);
}

function leaveRunAsSaved()
{
}

function savedSlot(editRun = leaveRunAsSaved)
{
    const profile = oldCatalogProfile();
    const storage = createMemoryStorage();
    const manager = createSaveManager(storage);
    const registries = registriesFor(profile);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
    });
    editRun(run, registries);
    manager.saveRun(run, createRng(SEED), SLOT);
    return {
        profile,
        storage,
        manager,
        saved: JSON.parse(storage.getItem(runKey(SLOT))),
    };
}

function policyWith({ ruleGroups = {}, repinOldRuns = DEFAULT_POLICY.repinOldRuns } = {})
{
    const policy = structuredClone(DEFAULT_POLICY);
    for (const [groupId, onLoad] of Object.entries(ruleGroups))
    {
        policy.ruleGroups[groupId].onLoad = onLoad;
    }
    policy.repinOldRuns = repinOldRuns;
    return policy;
}

function loadWith(slot, changes)
{
    return LoadSavedRunContext(
        slot.manager,
        SLOT,
        { saveUpgrades: policyWith(changes) },
    );
}

function assertOwnPin(context, slot)
{
    assert.ok(context.run, context.reason);
    assert.equal(context.run.gameProfile.hash, slot.profile.hash);
    assert.equal(slot.manager.listArchives().length, 0);
}

// Why the load kept a rule group's own copy, from the load ledger, or null when it did not.
function keptReason(slot, groupId)
{
    const field = `${CASES.keptLedgerField}.${groupId}`;
    const entries = slot.manager.runStatus().ledger?.entries ?? [];
    const entry = entries.find((row) => row.field === field);
    return entry
        ? entry.why
        : null;
}

// The run moved onto today's profile and took today's range, but kept one group's own copy.
function assertRepinnedKeeping(context, slot, groupId)
{
    assert.ok(context.run, context.reason);
    assert.equal(context.repinRefused, undefined);
    assert.equal(context.run.gameProfile.hash, current.hash);
    assert.notEqual(context.run.rangePolicy.advanceSpPerBand, CASES.oldAdvanceCost);
    assert.ok(keptReason(slot, groupId));
}

function withOldAdvanceCost(run)
{
    run.rangePolicy.advanceSpPerBand = CASES.oldAdvanceCost;
}

function milestoneGrants(milestoneId, grants)
{
    const entries = Object.entries(grants).map(([kind, grant]) =>
    {
        const withId = {
            ...grant,
            id: `${milestoneId}:${kind}`,
        };
        return [
            kind,
            withId,
        ];
    });
    return Object.fromEntries(entries);
}

function withOldCadenceMilestone(run)
{
    const { level, milestone } = CASES.oldCadenceMilestone;
    const cadence = run.progressionRuleSnapshot.cadence;
    const featLevels = new Set([
        ...cadence.feat,
        level,
    ]);
    cadence.feat = [...featLevels].sort((left, right) => left - right);
    run.skills[CLASS_TRACK] = {
        xp: 0,
        level,
        pendingDrafts: 0,
    };
    const milestoneId = `${CLASS_TRACK}:${level}`;
    run.classMilestones[milestoneId] = {
        ...structuredClone(milestone),
        classId: CLASS_ID,
        level,
        grants: milestoneGrants(milestoneId, milestone.grants),
    };
}

function withClassBonusEvery(every, level)
{
    return (run, registries) =>
    {
        run.levelRewardRuleSnapshot.classPrimary.every = every;
        while (run.level.level < level)
        {
            awardLevelXp(registries, run, xpToNext(registries, run.level.level));
        }
    };
}

function levelRewardsToday()
{
    return { ruleGroups: { [LEVEL_REWARDS_GROUP]: REPIN_TODAY } };
}

test('the shipped policy file has a sound shape and words for every line', () =>
{
    assert.deepEqual(SaveUpgradeProblems(shippedPolicy), []);
    for (const groupId of REPIN_RULE_GROUP_IDS)
    {
        const group = shippedPolicy.ruleGroups[groupId];
        assert.ok(
            group.label && group.hint,
            groupId,
        );
    }
    for (const code of Object.values(SAVE_UPGRADE_PROBLEMS))
    {
        assert.equal(
            typeof shippedPolicy.problemWords[code],
            'string',
            code,
        );
    }
    assert.deepEqual(SaveUpgradeProblems(DEFAULT_POLICY), []);
});

test('a broken policy names each mistake by path', () =>
{
    const broken = structuredClone(DEFAULT_POLICY);
    broken.repinOldRuns = CASES.brokenPolicy.repinOldRuns;
    delete broken.ruleGroups[RANGE_GROUP];
    broken.ruleGroups[UNKNOWN_GROUP] = { onLoad: CASES.brokenPolicy.unknownGroup };
    broken.ruleGroups[PROGRESSION_GROUP].onLoad = CASES.brokenPolicy.badChoice;
    delete broken.choices[REPIN_KEEP];
    const found = SaveUpgradeProblems(broken).map((problem) => `${problem.code} ${problem.path}`);
    const expected = [
        `${SAVE_UPGRADE_PROBLEMS.choiceMissing} choices.${REPIN_KEEP}`,
        `${SAVE_UPGRADE_PROBLEMS.groupMissing} ruleGroups.${RANGE_GROUP}`,
        `${SAVE_UPGRADE_PROBLEMS.groupUnknown} ruleGroups.${UNKNOWN_GROUP}`,
        `${SAVE_UPGRADE_PROBLEMS.onLoadUnknown} ruleGroups.${PROGRESSION_GROUP}.onLoad`,
        `${SAVE_UPGRADE_PROBLEMS.onLoadUnknown} ruleGroups.${UNKNOWN_GROUP}.onLoad`,
        `${SAVE_UPGRADE_PROBLEMS.switchNotBoolean} repinOldRuns`,
    ];
    assert.deepEqual(found.sort(), expected.sort());
});

test("the default policy moves range onto today and keeps the run's progression", () =>
{
    const slot = savedSlot(withOldAdvanceCost);
    const context = loadWith(slot);
    assert.ok(context.run, context.reason);
    assert.equal(context.run.gameProfile.hash, current.hash);
    assert.notEqual(context.run.rangePolicy.advanceSpPerBand, CASES.oldAdvanceCost);
    assert.deepEqual(context.run.progressionRuleSnapshot, slot.saved.progressionRuleSnapshot);
    assert.deepEqual(context.run.levelRewardRuleSnapshot, slot.saved.levelRewardRuleSnapshot);
});

test('a group set to keep leaves the run its own copy while the run re-pins', () =>
{
    const slot = savedSlot(withOldAdvanceCost);
    const context = loadWith(slot, { ruleGroups: { [RANGE_GROUP]: REPIN_KEEP } });
    assert.ok(context.run, context.reason);
    assert.equal(context.run.gameProfile.hash, current.hash);
    assert.deepEqual(context.run.rangePolicy, slot.saved.rangePolicy);
});

test("today's progression that would break earned milestones keeps the run's own", () =>
{
    const slot = savedSlot((run) =>
    {
        withOldCadenceMilestone(run);
        withOldAdvanceCost(run);
    });
    const context = loadWith(slot, { ruleGroups: { [PROGRESSION_GROUP]: REPIN_TODAY } });
    assertRepinnedKeeping(context, slot, PROGRESSION_GROUP);
    assert.match(keptReason(slot, PROGRESSION_GROUP), EARNED_CADENCE);
    assert.deepEqual(context.run.progressionRuleSnapshot, slot.saved.progressionRuleSnapshot);
});

test("today's level rewards that would change an earned character keep the run's own", () =>
{
    const {
        level,
        savedEvery,
        changedEvery,
    } = CASES.levelRewards;
    const run = {
        class: CLASS_ID,
        level: { level },
    };
    const saved = structuredClone(todaysLevelRewards);
    saved.classPrimary.every = savedEvery;
    const changed = structuredClone(saved);
    changed.classPrimary.every = changedEvery;
    const changes = LevelRewardChanges(
        run,
        saved,
        changed,
    );
    assert.ok(changes.includes(CLASS_BONUS_POINTS));

    const slot = savedSlot((saving, registries) =>
    {
        withClassBonusEvery(savedEvery, level)(saving, registries);
        withOldAdvanceCost(saving);
    });
    const context = loadWith(slot, levelRewardsToday());
    assertRepinnedKeeping(context, slot, LEVEL_REWARDS_GROUP);
    assert.ok(keptReason(slot, LEVEL_REWARDS_GROUP).includes(CLASS_BONUS_POINTS));
    assert.deepEqual(context.run.levelRewardRuleSnapshot, slot.saved.levelRewardRuleSnapshot);
});

test("today's level rewards move a run that has earned nothing they would change", () =>
{
    const { savedEvery, otherAttribute } = CASES.levelRewards;
    const slot = savedSlot((run, registries) =>
    {
        withClassBonusEvery(savedEvery, FIRST_LEVEL)(run, registries);
        run.levelRewardRuleSnapshot.classPrimaryAttribute[CLASS_ID] = otherAttribute;
    });
    const context = loadWith(slot, levelRewardsToday());
    assert.ok(context.run, context.reason);
    assert.equal(context.run.gameProfile.hash, current.hash);
    assert.equal(keptReason(slot, LEVEL_REWARDS_GROUP), null);
    assert.deepEqual(context.run.levelRewardRuleSnapshot, structuredClone(todaysLevelRewards));
});

test("a re-pin with no level-reward rules today keeps the run's snapshot and says so", () =>
{
    const { saved } = savedSlot();
    const before = structuredClone(saved.levelRewardRuleSnapshot);
    const registries = {
        gameProfile: current,
        balance: {},
    };
    const kept = RepinRunRules(
        saved,
        registries,
        {},
        policyWith(levelRewardsToday()),
    );
    assert.deepEqual(kept.map((group) => group.groupId), [LEVEL_REWARDS_GROUP]);
    assert.deepEqual(saved.levelRewardRuleSnapshot, before);
});

test('an onLoad outside the choices refuses the re-pin instead of keeping quietly', () =>
{
    const slot = savedSlot();
    const changes = { ruleGroups: { [RANGE_GROUP]: CASES.brokenPolicy.badChoice } };
    const context = loadWith(slot, changes);
    assertOwnPin(context, slot);
    assert.match(String(context.repinRefused), new RegExp(RANGE_GROUP));
});

test('with the master switch off no old run re-pins', () =>
{
    const slot = savedSlot(withOldAdvanceCost);
    const bytes = slot.storage.getItem(runKey(SLOT));
    const context = loadWith(slot, { repinOldRuns: false });
    assert.ok(context.run, context.reason);
    assert.equal(context.gameProfile.hash, slot.profile.hash);
    assert.equal(context.run.gameProfile.hash, slot.profile.hash);
    assert.equal(context.run.rangePolicy.advanceSpPerBand, CASES.oldAdvanceCost);
    assert.equal(context.repinRefused, undefined);
    assert.equal(slot.storage.getItem(runKey(SLOT)), bytes);
});
