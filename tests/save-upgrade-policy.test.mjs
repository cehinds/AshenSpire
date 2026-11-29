// Which rule groups an old run takes from today's profile on load comes from
// balance.saveUpgrades, so Score Studio can change it; a choice can never lose a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameDigest } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import { createMemoryStorage, createSaveManager, runKey } from '../src/engine/save.js';
import { LoadSavedRunContext } from '../src/engine/savedRunContext.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
    validateGameProfileSnapshot,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { REPIN_RULE_GROUP_IDS, REPIN_TODAY } from '../src/model/runRuleCopies.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';

const SLOT = 1;
const SEED = 611;
const CLASS_ID = 'reaver';
const STRIKE_ID = 'core.strike';
const OLD_STRIKE_STEP = 3;
const KEEP = 'keep';
const RANGE_GROUP = 'rangePolicy';
const PROGRESSION_GROUP = 'progression';
const OLD_ADVANCE_COST = 2;
const CLASS_TRACK = `class:${CLASS_ID}`;
const OLD_FEAT_LEVEL = 2;
// The groups #3144 moved onto today's copies; progression and level rewards kept the run's own.
const TODAY_GROUPS = [
    'rangePolicy',
    'reactionRules',
    'combatExpansionRules',
    'derivedStats',
    'equipmentProfiles',
];
const OLD_CADENCE_MILESTONE = {
    classId: CLASS_ID,
    level: OLD_FEAT_LEVEL,
    veteran: true,
    skillXpPaid: false,
    grants: {
        cards: {
            id: `${CLASS_TRACK}:${OLD_FEAT_LEVEL}:cards`,
            state: 'pending',
        },
        feat: {
            id: `${CLASS_TRACK}:${OLD_FEAT_LEVEL}:feat`,
            state: 'pending',
        },
    },
};
const saveUpgrades = contentBundle.balance.saveUpgrades;
const current = resolveGameProfile('default');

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

function savedSlot(profile, editRun = () => {})
{
    const storage = createMemoryStorage();
    const manager = createSaveManager(storage);
    const run = createRunState({
        registries: registriesFor(profile),
        classId: CLASS_ID,
        seed: SEED,
    });
    editRun(run);
    manager.saveRun(run, createRng(SEED), SLOT);
    return {
        storage,
        manager,
    };
}

function policyWith(changes)
{
    const policy = structuredClone(saveUpgrades);
    for (const [groupId, onLoad] of Object.entries(changes.ruleGroups || {}))
    {
        policy.ruleGroups[groupId].onLoad = onLoad;
    }
    if (changes.repinOldRuns !== undefined)
    {
        policy.repinOldRuns = changes.repinOldRuns;
    }
    return policy;
}

function withOldAdvanceCost(run)
{
    run.rangePolicy.advanceSpPerBand = OLD_ADVANCE_COST;
}

function withOldCadenceMilestone(run)
{
    const cadence = run.progressionRuleSnapshot.cadence;
    const featLevels = new Set([
        ...cadence.feat,
        OLD_FEAT_LEVEL,
    ]);
    cadence.feat = [...featLevels].sort((left, right) => left - right);
    run.skills[CLASS_TRACK] = {
        xp: 0,
        level: OLD_FEAT_LEVEL,
        pendingDrafts: 0,
    };
    const milestoneId = `${CLASS_TRACK}:${OLD_FEAT_LEVEL}`;
    run.classMilestones[milestoneId] = structuredClone(OLD_CADENCE_MILESTONE);
}

test('the shipped policy names every rule group and matches the re-pin it replaced', () =>
{
    assert.equal(saveUpgrades.repinOldRuns, true);
    assert.deepEqual(Object.keys(saveUpgrades.ruleGroups).sort(), [...REPIN_RULE_GROUP_IDS].sort());
    for (const [groupId, group] of Object.entries(saveUpgrades.ruleGroups))
    {
        const expected = TODAY_GROUPS.includes(groupId)
            ? REPIN_TODAY
            : KEEP;
        assert.equal(group.onLoad, expected, groupId);
        assert.ok(Object.hasOwn(saveUpgrades.choices, group.onLoad), groupId);
        assert.ok(group.label && group.hint, groupId);
    }
});

test('a group set to keep leaves the run its own copy while the run re-pins', () =>
{
    const oldProfile = oldCatalogProfile();
    const { storage, manager } = savedSlot(oldProfile, withOldAdvanceCost);
    const saved = JSON.parse(storage.getItem(runKey(SLOT)));
    const context = LoadSavedRunContext(manager, SLOT, {
        saveUpgrades: policyWith({ ruleGroups: { [RANGE_GROUP]: KEEP } }),
    });
    assert.ok(context.run, context.reason);
    assert.equal(context.run.gameProfile.hash, current.hash);
    assert.deepEqual(context.run.rangePolicy, saved.rangePolicy);
    assert.equal(context.run.rangePolicy.advanceSpPerBand, OLD_ADVANCE_COST);

    const defaults = LoadSavedRunContext(savedSlot(oldProfile, withOldAdvanceCost).manager, SLOT);
    assert.notEqual(defaults.run.rangePolicy.advanceSpPerBand, OLD_ADVANCE_COST);
});

test("today's progression with an older cadence loads the run on its own pin", () =>
{
    const oldProfile = oldCatalogProfile();
    const { storage, manager } = savedSlot(oldProfile, withOldCadenceMilestone);
    const saved = JSON.parse(storage.getItem(runKey(SLOT)));
    const context = LoadSavedRunContext(manager, SLOT, {
        saveUpgrades: policyWith({ ruleGroups: { [PROGRESSION_GROUP]: REPIN_TODAY } }),
    });
    assert.ok(context.run, context.reason);
    assert.equal(manager.listArchives().length, 0);
    assert.ok(context.run.classMilestones[`${CLASS_TRACK}:${OLD_FEAT_LEVEL}`]);
    assert.equal(context.run.gameProfile.hash, oldProfile.hash);
    assert.match(String(context.repinRefused), /earned cadence/);
    assert.deepEqual(context.run.progressionRuleSnapshot, saved.progressionRuleSnapshot);
});

test('with the master switch off no old run re-pins', () =>
{
    const oldProfile = oldCatalogProfile();
    const { storage, manager } = savedSlot(oldProfile, withOldAdvanceCost);
    const bytes = storage.getItem(runKey(SLOT));
    const context = LoadSavedRunContext(manager, SLOT, {
        saveUpgrades: policyWith({ repinOldRuns: false }),
    });
    assert.ok(context.run, context.reason);
    assert.equal(context.gameProfile.hash, oldProfile.hash);
    assert.equal(context.run.gameProfile.hash, oldProfile.hash);
    assert.equal(context.run.rangePolicy.advanceSpPerBand, OLD_ADVANCE_COST);
    assert.equal(context.repinRefused, undefined);
    assert.equal(storage.getItem(runKey(SLOT)), bytes);
});
