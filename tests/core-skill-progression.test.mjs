import { StampOfferKey } from '../src/model/upgradeOffer.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRunCombat as createRunCombatWithBenefits } from '../src/engine/runCombat.js';
import { withoutStanceBenefits } from './legacyStanceRules.mjs';
// These numbers pin the pre-Wave-2.5 arithmetic, so the fight plays the rules of one created before the stance benefits (tests/stance-benefits.test.mjs owns those).
const createRunCombat = (...args) => withoutStanceBenefits(createRunCombatWithBenefits(...args));
import { createRng } from '../src/engine/rng.js';
import { dispatch, previewCard } from '../src/engine/combat.js';
import { commitCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import {
    recordSkillXp,
    skillXpReceipt,
    settleConfiguredSkillProgression,
} from '../src/engine/skillXp.js';
import { awardSkillXp, xpToNext, skillBonusFor } from '../src/model/skills.js';
import { resolveCard } from '../src/model/registries.js';
import { allocateAttributePoint, rederivePools } from '../src/model/levelup.js';
import {
    configuredSkillProgression,
    configuredCharacterLevels,
    skillLevelNotices,
    acknowledgeSkillLevelNotices,
    acknowledgeVictoryReceipt,
    silenceVictoryLevelNotices,
    configuredCharacterXpMultiplier,
} from '../src/model/gameProfileProgression.js';
import { createSaveManager, createMemoryStorage } from '../src/engine/save.js';
import { mountGameProfileLevelUp } from '../src/ui/components/gameProfileLevelUp.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import {
    gameProfileRewardOffers,
    ArmamentRewardRule,
    ArmamentRewardStep,
} from '../src/model/gameProfileRewards.js';
import { grantSmithingReward, smithingRewardId } from '../src/model/smithing.js';
import { readFileSync } from 'node:fs';
import { runCombatEnd } from '../src/engine/runCombat.js';
import { foldCombatPlaysEver } from '../src/model/playsEver.js';
import { isConfiguredRun } from '../src/model/gameProfileRun.js';
import { gameModule } from '../src/model/gameProfile.js';
import { skillKindOf, coreCardRanks, pendingRankUpRows } from '../src/model/skills.js';
import { awardLevelXp, combatXpReceipt } from '../src/model/levelup.js';
import { combatXpGains } from '../src/model/rewardprogress.js';
import { validateRunShape } from '../src/model/state.js';
import { MountRewards } from '../src/ui/screens/reward.js';
import { withKitDom } from './helpers/dom.mjs';
import { withModalDom } from './helpers/dom.mjs';
import { pinLegacyRests } from './helpers/legacy-core-rests.mjs';

const profile = resolveGameProfile('core');
const reg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
function live(classId = 'reaver')
{
    const run = createRunState({
        registries: reg,
        seed: 511,
        classId,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    // A second, different group must not gain XP merely by being equipped.
    run.loadout.sets.leftHand[0] = 'roundShield';
    // Owner, 2026-11-17 (gear `statPoints`): the Round Shield grants CON +1, so the pools re-derive (max HP 50 -> 55) as an
    // equip would, and a save of this run then loads.
    rederivePools(reg, run, 'test');
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(run.seed),
        enemyIds: ['wanderingSoldier'],
    });
    return { run, combat };
}
function play(combat, id, extra = {})
{
    const card = Object.values(combat.piles).flat().find(card => card.cardId === id);
    assert.ok(card, id);
    for (const pile of Object.values(combat.piles))
    {
        const at = pile.indexOf(card);
        if (at >= 0)
        {
            pile.splice(at, 1);
        }
    }
    Object.assign(card, extra);
    combat.piles.hand.push(card);
    combat.player.energy = combat.player.energyMax;
    combat.player.stamina = combat.player.maxStamina;
    combat.player.mana = combat.player.maxMana;
    return dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        ...(id === 'core.strike' ? { targetId: combat.enemies[0].id } : {}),
    });
}

test('live Core implicit Strike pays its used weapon group; previews and unused offhand pay nothing', () =>
{
    const { combat } = live();
    const card = combat.piles.hand.find(card => card.cardId === 'core.strike');
    const before = structuredClone(combat.skillXp);
    const initialHp = combat.enemies[0].hp;
    const effectiveStrength = combat.player.attributes.strength;
    if (card)
    {
        previewCard(combat, card.instanceId, combat.enemies[0].id);
    }
    assert.deepEqual(combat.skillXp, before);
    play(combat, 'core.strike');
    const hit = combat.eventLog.find(event =>
        event.type === 'damageDealt' && event.sourceId === 'player'
    );
    assert.equal(hit.usedArmamentId, 'greatsword');
    assert.deepEqual(combat.skillXp.player.usedArmaments, ['greatsword']);
    const committed = combat.eventLog.find(event => event.type === 'cardPlayed').cardInstance;
    assert.equal(committed.usedArmamentId, 'greatsword');
    assert.equal(
        committed.sourceArmamentId,
        undefined,
        'receipt identity cannot alter rating scope',
    );
    // Current gear contributes to the actor's effective STR. Core ships Poise off
    // (stagger.poise), so the weapon deals no Poise.
    const [receipt] = hit.damageReceipt.hits;
    assert.equal(
        receipt.sources.find(row => row.id === 'ar:0').amount,
        effectiveStrength,
        'attribution preserves the actor STR damage source',
    );
    assert.ok(hit.amount > 0, 'this successful contact removes HP');
    assert.equal(hit.amount, initialHp - combat.enemies[0].hp);
    assert.deepEqual([receipt.poiseReduced, receipt.poiseDamage || 0], [0, 0]);
    assert.ok(skillXpReceipt(combat)['item:blade'] > 0);
    assert.equal(skillXpReceipt(combat)['item:shield'], undefined);
    recordSkillXp(combat, { type: 'combatEnd', victory: true });
    assert.equal(skillXpReceipt(combat)['item:shield'], undefined);
});

test('an explicitly used offhand pays that group, and a granted utility card records its lending focus', () =>
{
    const { combat } = live();
    play(combat, 'core.strike', { sourceHand: 'left' });
    assert.ok(skillXpReceipt(combat)['item:shield'] > 0);
    assert.equal(skillXpReceipt(combat)['item:blade'], undefined);
    const { combat: herald } = live('herald');
    // Owner ruling 2026-11-21: the shipped sceptre no longer grants Mana Surge, so lend one as the granting item would.
    herald.piles.hand.push({
        instanceId: 'granted:boneSceptre:core.manaSurge:0',
        cardId: 'core.manaSurge',
        upgraded: false,
        equipmentRole: 'granted',
        grantedBy: 'boneSceptre',
    });
    play(herald, 'core.manaSurge');
    assert.deepEqual(herald.skillXp.player.xp, { 'item:magic-focus': 0 });
    recordSkillXp(herald, { type: 'combatEnd', victory: true });
    assert.ok(skillXpReceipt(herald)['item:magic-focus'] > 0);
    assert.equal(skillXpReceipt(herald)['item:shield'], undefined);
});

test('a physical Strike that resolves unarmed does not credit the held focus for its aggregate AR', () =>
{
    for (const extra of [{}, { sourceHand: 'right' }])
    {
        const { combat } = live('herald');
        combat.piles.hand.push({
            instanceId: 'earned-strike',
            cardId: 'core.strike',
            upgraded: false,
        });
        play(combat, 'core.strike', extra);
        recordSkillXp(combat, { type: 'combatEnd', victory: true });
        assert.equal(skillXpReceipt(combat)['item:magic-focus'], undefined);
        assert.equal(
            combat.eventLog.find(event => event.type === 'cardResolved').usedArmamentId,
            null,
        );
    }
});

test('an unarmed Counter keeps explicit null on its Block event and never credits the held focus', () =>
{
    const { combat } = live('herald');
    combat.piles.hand.push({
        instanceId: 'earned-counter',
        cardId: 'core.counter',
        upgraded: false,
    });
    play(combat, 'core.counter', { sourceHand: 'right' });
    const block = combat.eventLog.find(event => event.type === 'blockGained');
    assert.ok(block, 'the real Counter resolves its authored Block');
    assert.equal(Object.hasOwn(block, 'usedArmamentId'), true);
    assert.equal(block.usedArmamentId, null);
    assert.equal(combat.eventLog.find(event => event.type === 'cardResolved').usedArmamentId, null);
    recordSkillXp(combat, { type: 'combatEnd', victory: true });
    assert.equal(skillXpReceipt(combat)['item:magic-focus'], undefined);
    assert.equal(combat.skillXp.player?.usedArmaments, undefined);
});

test('source receipt metadata leaves actual Strike damage identical with progression disabled', () =>
{
    const disabledProfile = resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: { progression: false },
    });
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, disabledProfile)),
        disabledProfile,
    );
    const run = createRunState({ registries, seed: 511, classId: 'reaver' });
    run.loadout.sets.leftHand[0] = 'roundShield';
    const control = createRunCombat({
        registries,
        run,
        rng: createRng(run.seed),
        enemyIds: ['wanderingSoldier'],
    });
    const { combat } = live();
    play(control, 'core.strike');
    play(combat, 'core.strike');
    const hit = state => state.eventLog.find(event => event.type === 'damageDealt');
    for (const field of ['amount', 'blocked', 'hpLoss', 'poiseMitigated', 'wardMitigated'])
    {
        assert.equal(hit(combat)[field], hit(control)[field], field);
    }
    assert.equal(control.enemies[0].hp, combat.enemies[0].hp);
    assert.deepEqual(control.rng.getCounters(), combat.rng.getCounters());
    assert.equal(
        hit(control).usedArmamentId,
        'greatsword',
        'action identity remains available when XP is disabled',
    );
    assert.deepEqual(skillXpReceipt(control), {});
    assert.equal(hit(combat).usedArmamentId, 'greatsword');
});

test('used groups survive a real checkpoint and late receipts keep the committed source after swapping', () =>
{
    const { run, combat } = live();
    play(combat, 'core.strike');
    const before = skillXpReceipt(combat)['item:blade'];
    commitCombatSnapshot({ run, combat, nodeId: 'n1_4', encounterId: 'patrol' });
    const invalid = structuredClone(run.combatEntered.snapshot);
    invalid.skillXp.player.usedArmaments = ['greatsword', 'greatsword'];
    assert.ok(combatSnapshotProblems(invalid).some(problem => problem.includes('usedArmaments')));
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, combat.rng);
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, JSON.stringify(saves.runStatus()));
    const resumed = restoreCombatSnapshot({
        registries: reg,
        rng: createRng(run.seed),
        expectedGameProfile: loaded.gameProfile,
        snapshot: loaded.combatEntered.snapshot,
    });
    resumed.loadout.sets.rightHand[0] = 'boneSceptre';
    assert.deepEqual(resumed.skillXp.player.usedArmaments, ['greatsword']);
    assert.equal(
        resumed.eventLog.find(event => event.type === 'cardPlayed').cardInstance.usedArmamentId,
        'greatsword',
        'the committed identity survives resume and a later swap',
    );
    resumed.emit('damageDealt', {
        sourceId: 'player',
        targetId: resumed.enemies[0].id,
        amount: 1,
        usedArmamentId: 'greatsword',
        sourceHand: 'right',
    });
    resumed.emit('combatEnd', { victory: true });
    assert.ok(skillXpReceipt(resumed)['item:blade'] > before);
    assert.equal(skillXpReceipt(resumed)['item:magic-focus'], undefined);
    assert.equal(skillXpReceipt(resumed)['item:shield'], undefined);
});

test('actual crossings use authored curves without legacy queues or extra configured reward rolls', () =>
{
    const { run, combat } = live();
    run.skills['item:blade'] = { level: 0, xp: xpToNext(reg, 'weapon', 0) - 1, pendingDrafts: 0 };
    run.skills['class:reaver'] = { level: 0, xp: xpToNext(reg, 'class', 0) - 1, pendingDrafts: 0 };
    play(combat, 'core.strike');
    const counters = combat.rng.getCounters();
    const awards = settleConfiguredSkillProgression(reg, run, combat, { victory: true });
    assert.deepEqual(
        combat.rng.getCounters(),
        counters,
        'numeric skill progression consumes no reward RNG',
    );
    assert.equal(run.skills['item:blade'].level, 1);
    assert.equal(run.skills['class:reaver'].level, 1);
    assert.equal(run.skills['item:shield'], undefined);
    const progression = skillLevelNotices(reg, [awards.classAward, ...awards.trackAwards], {
        usedArmaments: combat.skillXp.player.usedArmaments,
    });
    assert.deepEqual(progression.map(row => row.skillId), ['class:reaver', 'item:blade']);
    assert.deepEqual(progression[1].weapons, ['Greatsword']);
    assert.equal(run.skills['item:blade'].pendingDrafts, 0);
    assert.equal(run.skills['class:reaver'].pendingDrafts, 0);
    assert.equal(run.gameProfileRewardOffers, undefined);
    // Cross the higher cadences too: no inaccessible ranks, feats or attributes.
    awardSkillXp(reg, run, 'item:blade', 10000, { queueRewards: false });
    assert.deepEqual(Object.keys(run.skills['item:blade']).sort(), [
        'level',
        'pendingDrafts',
        'xp',
    ]);
    const ledger = structuredClone(run.skills);
    assert.deepEqual(settleConfiguredSkillProgression(reg, run, combat, { victory: true }), {
        trackAwards: [],
        classAward: null,
    });
    assert.deepEqual(
        run.skills,
        ledger,
        'a duplicated terminal callback cannot pay the same combat twice',
    );
    const control = structuredClone(run);
    const rewardRng = createRng(811), controlRng = createRng(811);
    assert.deepEqual(
        gameProfileRewardOffers(reg, run, rewardRng, { offerId: 'same' }),
        gameProfileRewardOffers(reg, control, controlRng, { offerId: 'same' }),
    );
    assert.deepEqual(rewardRng.getCounters(), controlRng.getCounters());
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, combat.rng);
    assert.deepEqual(
        saves.loadRun(reg)?.skills,
        run.skills,
        'crossed levels and empty unsupported queues survive the real save door',
    );
});

test('the summary survives save/load, acknowledges once, and cannot reopen after acknowledgement', () =>
{
    const { run } = live();
    const rows = skillLevelNotices(reg, [
        { skillId: 'class:reaver', before: 0, after: 1, levelUps: 1 },
        { skillId: 'item:blade', before: 0, after: 2, levelUps: 2 },
    ], { usedArmaments: ['greatsword'] });
    assert.deepEqual(skillLevelNotices(reg, [{ skillId: 'item:blade', levelUps: 0 }]), []);
    run.gameProfilePendingReward = {
        offerId: 'notice',
        source: 'combat',
        after: 'map',
        levelOffers: 0,
        progression: rows,
    };
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, createRng(run.seed));
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, JSON.stringify(saves.runStatus()));
    withModalDom(() =>
    {
        const app = document.createElement('main');
        document.body.append(app);
        let continued = 0;
        mountGameProfileLevelUp(app, {
            rows: loaded.gameProfilePendingReward.progression,
            onContinue()
            {
                acknowledgeSkillLevelNotices(loaded.gameProfilePendingReward);
                continued++;
                saves.saveRun(loaded, createRng(run.seed));
            },
        });
        assert.match(app.querySelector('[data-skill="class:reaver"]').textContent, /Level 0 → 1/);
        assert.match(app.querySelector('[data-skill="item:blade"]').textContent, /Level 0 → 2/);
        assert.match(
            app.querySelector('[data-skill="item:blade"]').textContent,
            /Greatsword \(Blade group\)/,
        );
        assert.equal(
            app.querySelector('.reward-door').dataset.size,
            'md',
            'keep the shared modal width when adding receipt attributes',
        );
        const done = app.querySelector('#reward-level-continue');
        done.click();
        done.click();
        assert.equal(continued, 1);
        assert.equal(saves.loadRun(reg).gameProfilePendingReward.progression, undefined);
    });
});

test('Legacy/Current keep existing XP reward queues; disabled configured progression stays off', () =>
{
    const legacy = createRegistries(contentBundle);
    const run = createRunState({ registries: legacy, seed: 511, classId: 'reaver' });
    assert.equal(configuredSkillProgression(run), false);
    awardSkillXp(legacy, run, 'item:blade', xpToNext(legacy, 'weapon', 0));
    assert.equal(run.skills['item:blade'].pendingDrafts, 1);
    const { combat } = live();
    const disabled = {
        ...combat,
        gameProfile: {
            ...combat.gameProfile,
            modules: { ...combat.gameProfile.modules, progression: undefined },
        },
        skillXp: {},
    };
    recordSkillXp(disabled, {
        type: 'damageDealt',
        sourceId: 'player',
        targetId: disabled.enemies[0].id,
        amount: 10,
        usedArmamentId: 'greatsword',
    });
    assert.deepEqual(disabled.skillXp, {});
});

test('Core crossing receipts show actual informational levels, persist details and resume old receipts safely', () =>
{
    const { run } = live();
    run.skills['item:blade'] = { level: 4, xp: 0, pendingDrafts: 0 };
    const award = awardSkillXp(reg, run, 'item:blade', xpToNext(reg, 'weapon', 4), {
        queueRewards: false,
    });
    const rows = skillLevelNotices(reg, [award], { run, usedArmaments: ['greatsword'] });
    assert.deepEqual(rows[0].effects, {
        version: 1,
        changes: [],
        nextMilestone: null,
        maxLevel: 10,
    });
    assert.ok(
        run.deck.every(inst => skillBonusFor(reg, run, inst) === 0),
        'Core starter cards do not acquire the legacy school flat',
    );
    const classAward = awardSkillXp(reg, run, 'class:reaver', xpToNext(reg, 'class', 0), {
        queueRewards: false,
    });
    assert.deepEqual(
        skillLevelNotices(reg, [classAward], { run })[0].effects.changes,
        [],
        'unowned mastery gates cannot become Core unlocks',
    );
    run.gameProfilePendingReward = {
        offerId: 'effects',
        source: 'combat',
        after: 'map',
        levelOffers: 0,
        progression: rows,
    };
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, createRng(run.seed));
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, saves.runStatus().reason);
    assert.deepEqual(loaded.gameProfilePendingReward.progression, rows);
    const paid = structuredClone(loaded.skills);
    withModalDom(() =>
    {
        document.body.classList.add('reduced-motion');
        const app = document.createElement('main');
        document.body.append(app);
        const oldRows = rows.map(({ effects, ...row }) => row);
        mountGameProfileLevelUp(app, {
            rows: oldRows,
            registries: reg,
            run: loaded,
            onContinue()
            {},
        });
        assert.equal(
            app.querySelector('.reward-skill-effects li').textContent,
            'No stat bonus or unlock at this level.',
        );
        const meter = app.querySelector('[role="progressbar"]');
        assert.equal(meter.getAttribute('aria-valuenow'), '5');
        assert.equal(meter.getAttribute('aria-valuemax'), '10');
    });
    assert.deepEqual(
        loaded.skills,
        paid,
        'rendering an old receipt never pays or queues progression',
    );
});

test('school milestones report resolved old/new card numbers, multilevel gains and the next real benefit', () =>
{
    const source = createRegistries(contentBundle);
    const run = createRunState({ registries: source, seed: 511, classId: 'reaver' });
    run.skills['item:blade'] = { level: 3, xp: 0, pendingDrafts: 0 };
    const noGain = awardSkillXp(source, run, 'item:blade', xpToNext(source, 'weapon', 3), {
        queueRewards: false,
    });
    const next = skillLevelNotices(source, [noGain], { run })[0].effects;
    assert.deepEqual(next.changes, []);
    assert.equal(next.nextMilestone.level, 5);
    // Owner ruling 2026-11-28: Gorefire Slash stores its 1:1 base of 2.
    assert.ok(next.nextMilestone.labels.includes('Gorefire Slash · Damage 2 → 3'));
    const card = run.deck.find(inst => inst.cardId === 'gorefireSlash');
    const oldFace = resolveCard(source, { ...card, skillBonus: skillBonusFor(source, run, card) });
    const award = awardSkillXp(source, run, 'item:blade', xpToNext(source, 'weapon', 4), {
        queueRewards: false,
    });
    const notice = skillLevelNotices(source, [award], { run })[0];
    const newFace = resolveCard(source, { ...card, skillBonus: skillBonusFor(source, run, card) });
    assert.ok(notice.effects.changes.some(change =>
        change.label === 'Gorefire Slash · Damage'
        && change.before === oldFace.effects[0].amount && change.after === newFace.effects[0].amount
    ));
    assert.equal(notice.effects.nextMilestone.level, 10);
    run.skills['item:blade'] = { level: 4, xp: 0, pendingDrafts: 0 };
    const cost = [4, 5, 6, 7, 8, 9].reduce(
        (sum, level) => sum + xpToNext(source, 'weapon', level),
        0,
    );
    const multi = awardSkillXp(source, run, 'item:blade', cost, { queueRewards: false });
    const effects = skillLevelNotices(source, [multi], { run })[0].effects;
    assert.equal(multi.after, 10);
    assert.ok(
        effects.changes.some(change =>
            change.label === 'Gorefire Slash · Damage' && change.before === 2 && change.after === 4
        ),
    );
    assert.equal(effects.nextMilestone, null, 'the level cap cannot promise a further bonus');
});

test('shared schools count simultaneous gains once and skip rounded multihit non-benefits', () =>
{
    const source = createRegistries(contentBundle);
    const run = createRunState({ registries: source, seed: 511, classId: 'reaver' });
    run.deck = [{ cardId: 'twinPrick', instanceId: 'two-hits' }];
    run.sideboard = [];
    run.skills['item:blade'] = { level: 4 };
    run.skills.dualWield = { level: 5 };
    const waiting =
        skillLevelNotices(source, [{ skillId: 'item:blade', before: 3, after: 4, levelUps: 1 }], {
            run,
        })[0].effects;
    assert.equal(
        waiting.nextMilestone.level,
        10,
        'level 5 is absorbed by existing per-hit rounding',
    );
    run.skills['item:blade'].level = 5;
    const rounded =
        skillLevelNotices(source, [{ skillId: 'item:blade', before: 4, after: 5, levelUps: 1 }], {
            run,
        })[0].effects;
    assert.deepEqual(
        rounded.changes,
        [],
        'a larger stamped flat is not itself a card-number benefit',
    );
    run.deck = [{ cardId: 'gorefireSlash', instanceId: 'one-hit' }];
    const both = skillLevelNotices(source, [
        { skillId: 'item:blade', before: 4, after: 5, levelUps: 1 },
        { skillId: 'dualWield', before: 4, after: 5, levelUps: 1 },
    ], { run });
    assert.deepEqual(
        both.map(row => row.effects.changes.map(change => [change.before, change.after])),
        [[[2, 3]], [[3, 4]]],
    );
});

test('actual main defeat settlement persists earned weapon notice, resumes once, then finishes the loss', async () =>
{
    const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const body = (start, end) =>
        source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    const { run, combat } = live();
    run.skills['item:blade'] = { level: 0, xp: xpToNext(reg, 'weapon', 0) - 1, pendingDrafts: 0 };
    play(combat, 'core.strike');
    combat.player.hp = 0;
    run.combatPendingOutcome = { result: 'defeat' };
    const saves = createSaveManager(createMemoryStorage());
    const screens = [],
        notices = [],
        deps = {
            runCombatEnd,
            foldCombatPlaysEver,
            isConfiguredRun,
            configuredSkillProgression,
            configuredCharacterLevels,
            skillXpReceipt,
            skillKindOf,
            settleConfiguredSkillProgression,
            skillLevelNotices,
            combatXpReceipt,
            gameModule,
            awardLevelXp,
            combatXpGains,
            acknowledgeSkillLevelNotices,
            acknowledgeVictoryReceipt,
            silenceVictoryLevelNotices,
            configuredCharacterXpMultiplier,
            SyncHudCinders: () =>
            {},
            StampOfferKey,
        };
    const make = run =>
        new Function(
            'deps',
            'run',
            'combat',
            'registries',
            'saves',
            'screens',
            'notices',
            `
    const { ${Object.keys(deps).join(', ')} } = deps;
    const activeSlot = 1, rng = combat.rng, app = {}; let xpCombat = combat;
    const persist = () => saves.saveRun(run, rng);
    const persistOrWarn = () => { persist(); return true; }, persistContinuing = () => { persistOrWarn(); };
    const audio = { stopMusic() {} }, sfx = { play() {} }, sendLanStatus = () => {};
    const rollLevelChoices = () => [], showFinishedRun = victory => screens.push(victory);
    const showMap = () => { throw Error('Defeat cannot return to map'); };
    const advanceAct = () => { throw Error('Defeat cannot advance act'); };
    const gameProfileRewardOffers = () => { throw Error('Defeat cannot roll rewards'); };
    const mountGameProfileLevelUp = (_app, model) => notices.push(model);
    ${body('async function onCombatEnd(', '\n// ---- non-combat nodes')}
    ${body('function beginGameProfileReward(', '\nfunction showShop(')}
    return { settle: () => onCombatEnd('defeat', combat, { pool: 'normal' }), resume: showGameProfileReward,
      emptyDefeat: () => beginGameProfileReward({ after: 'defeat', noticeOnly: true }) };
  `,
        )(deps, run, combat, reg, saves, screens, notices);
    const main = make(run);
    const playedId = Object.keys(combat.player.abilityRiders.instanceUsesCombat)[0];
    assert.ok(playedId, 'fixture: a deck card was played');
    assert.equal(
        run.deck.find(card => card.instanceId === playedId)?.playsEver,
        undefined,
        'fixture: nothing is folded before the fight ends',
    );
    await main.settle();
    assert.equal(
        run.deck.find(card => card.instanceId === playedId)?.playsEver,
        1,
        "the real onCombatEnd folds the fight's plays into the deck copy (playsEver)",
    );
    assert.equal(run.skills['item:blade'].level, 1);
    assert.equal(run.skills['class:reaver']?.level || 0, 0, 'loss does not invent class XP');
    assert.deepEqual(
        run.gameProfilePendingReward.progression[0].effects.changes,
        [],
        'the real settlement persists the actual lack of a stat gain',
    );
    assert.deepEqual(screens, [], 'the earned notice precedes the finished loss');
    assert.equal(notices.length, 1);
    assert.equal(run.gameProfilePendingReward.after, 'defeat');
    assert.equal(run.gameProfilePendingReward.noticeOnly, true);
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, saves.runStatus().reason);
    assert.equal(loaded.hp, 0);
    assert.equal(loaded.combatPendingOutcome, undefined);
    assert.equal(loaded.combatEntered, null);
    const ledger = structuredClone(loaded.skills);
    await main.settle();
    assert.equal(notices.length, 1, 'duplicate terminal callback cannot redisplay or pay');
    const resumed = make(loaded);
    resumed.resume();
    assert.equal(notices.length, 2);
    assert.match(notices[1].rows[0].weapons.join(', '), /Greatsword/);
    notices[1].onContinue();
    assert.deepEqual(screens, [false]);
    assert.equal(saves.loadRun(reg).gameProfilePendingReward, undefined);
    assert.deepEqual(
        saves.loadRun(reg).skills,
        ledger,
        'resume and acknowledgement cannot repay XP',
    );
    assert.equal(loaded.gameProfileRewardOffers, undefined);
    for (const change of [{ noticeOnly: false }, { source: 'level' }, { levelOffers: 1 }])
    {
        const invalid = {
            ...run,
            gameProfilePendingReward: { ...run.gameProfilePendingReward, ...change },
        };
        assert.ok(validateRunShape(invalid).some(problem => /Defeat progression/.test(problem)));
    }
    resumed.emptyDefeat();
    assert.deepEqual(
        screens,
        [false, false],
        'a loss without crossings finishes without a notice or map visit',
    );
    assert.equal(loaded.gameProfilePendingReward, undefined);
});

test('Core XP affects only class and used weapon groups with independently configurable rates', () =>
{
    const settleAt = (multiplier, weaponMultiplier = multiplier) =>
    {
        const profile = resolveGameProfile({
            formatVersion: 1,
            core: 'ashen.core@2.0.0',
            modules: {
                progression: {
                    classXpMultiplier: multiplier,
                    weaponXpMultiplier: weaponMultiplier,
                },
            },
        });
        const registries = bindGameProfileRegistries(
            createRegistries(applyGameProfileToContent(contentBundle, profile)),
            profile,
        );
        const run = createRunState({ registries, seed: 511, classId: 'reaver' });
        const combat = createRunCombat({
            registries,
            run,
            rng: createRng(run.seed),
            enemyIds: ['wanderingSoldier'],
        });
        recordSkillXp(combat, {
            type: 'damageDealt',
            sourceId: 'player',
            targetId: combat.enemies[0].id,
            amount: 10,
            usedArmamentId: 'greatsword',
        });
        recordSkillXp(combat, { type: 'impactDealt', targetId: 'player', amount: 1000 });
        recordSkillXp(combat, { type: 'attackEvaded', targetId: 'player' });
        recordSkillXp(combat, { type: 'combatEnd', victory: true });
        const receipt = skillXpReceipt(combat);
        const awards = settleConfiguredSkillProgression(registries, run, combat, { victory: true });
        return { receipt, awards, run };
    };
    const fast = settleAt(1),
        slow = settleAt(0.5),
        off = settleAt(0),
        weaponOnlySlow = settleAt(1, 0.5);
    assert.equal(weaponOnlySlow.awards.classAward.gained, fast.awards.classAward.gained);
    assert.equal(weaponOnlySlow.awards.trackAwards[0].gained, slow.awards.trackAwards[0].gained);
    assert.deepEqual(
        slow.receipt,
        fast.receipt,
        'rate changes settlement, never combat receipt attribution',
    );
    assert.equal(slow.awards.classAward.gained, Math.floor(fast.awards.classAward.gained / 2));
    assert.equal(
        slow.awards.trackAwards[0].gained,
        Math.floor(fast.awards.trackAwards[0].gained / 2),
    );
    assert.deepEqual(Object.keys(slow.run.skills).sort(), ['class:reaver', 'item:blade']);
    assert.equal(off.awards.classAward, null);
    assert.equal(off.awards.trackAwards[0].gained, 0);
    assert.equal(gameModule(profile, 'progression').weaponXpMultiplier, 1);
});

test('old snapshots keep their original rate and invalid authored rates are refused', async () =>
{
    const { configuredSkillXpMultiplier } = await import('../src/model/gameProfileProgression.js');
    assert.equal(
        configuredSkillXpMultiplier({
            gameProfile: { modules: { progression: { mode: 'configured' } } },
        }),
        1,
    );
    for (const weaponXpMultiplier of [-1, 11, 'slow'])
    {
        assert.throws(() => resolveGameProfile({
            formatVersion: 1,
            core: 'ashen.core@2.0.0',
            modules: { progression: { weaponXpMultiplier } },
        }));
    }
});

test('Core character levels follow the bundle; earned points stay claimable on old snapshots', async () =>
{
    const { previewGameProfileRest, beginGameProfileRest } = await import(
        '../src/model/gameProfileRest.js'
    );
    const { gameProfileRestModel } = await import('../src/ui/models/GameProfileRestModel.js');
    const { run } = live();
    assert.equal(gameModule(profile, 'progression').characterLevels, true);
    assert.equal(configuredCharacterLevels(run), true);
    const old = structuredClone(run);
    old.gameProfile.modules.progression.characterLevels = false; // snapshot from the skill-only era
    old.level = { level: 3, xp: 200, unspentPoints: 2 };
    pinLegacyRests(old); // Level Up is no longer a shipped rest service; a run pinned before the one-pick rest keeps it
    assert.equal(configuredCharacterLevels(old), false);
    old.mapNodeId = 'rest-test';
    old.mapGraph = {
        nodes: { 'rest-test': { id: 'rest-test', type: 'shrine', actualType: 'rest' } },
    };
    const visit = beginGameProfileRest(old);
    assert.equal(
        gameProfileRestModel(reg, old, visit).services.some(row => row.id === 'levelUp'),
        true,
        'already earned attributes remain claimable',
    );
    assert.equal(
        previewGameProfileRest(reg, old, 'levelUp', { attributeId: 'strength' }).run.level
            .unspentPoints,
        1,
    );
    const spent = structuredClone(old);
    spent.level.unspentPoints = 0;
    assert.throws(
        () => previewGameProfileRest(reg, spent, 'levelUp', { attributeId: 'strength' }),
        /leveling is disabled/,
    );
    assert.equal(
        gameProfileRestModel(reg, spent, visit).services.some(row => row.id === 'levelUp'),
        false,
    );
});

test('a Core fight pays character XP, levels, and the rest offers and commits Level Up', async () =>
{
    const { beginGameProfileRest, commitGameProfileRest } = await import(
        '../src/model/gameProfileRest.js'
    );
    const { gameProfileRestModel } = await import('../src/ui/models/GameProfileRestModel.js');
    const { run } = live();
    const xp =
        combatXpReceipt(reg, { victory: true, pool: 'normal', kills: 1, characterMultiplier: 1 })
            .total;
    assert.ok(xp > 0, 'a won Core fight pays character XP');
    // Same call main.js makes once configuredCharacterLevels(run) is true.
    assert.equal(configuredCharacterLevels(run), true);
    const award = awardLevelXp(reg, run, 100000, {
        pointsPerLevel: gameModule(run, 'progression').attributePointsPerLevel || 0,
        grantStats: !!gameModule(run, 'stats'),
    });
    assert.ok(award.levelUps > 0, 'enough XP levels the character');
    assert.ok(run.level.unspentPoints > 0, 'the level queues attribute points');
    run.mapNodeId = 'rest-test';
    run.mapGraph = {
        nodes: { 'rest-test': { id: 'rest-test', type: 'shrine', actualType: 'rest' } },
    };
    // The shipped one-pick rest has no Level Up service; a run pinned before it (legacy rests) still offers and commits it.
    assert.equal(
        gameProfileRestModel(reg, run, beginGameProfileRest(structuredClone(run))).services.some(
            r => r.id === 'levelUp',
        ),
        false,
        'shipped rests offer no Level Up',
    );
    pinLegacyRests(run);
    const visit = beginGameProfileRest(run);
    const row = gameProfileRestModel(reg, run, visit).services.find(r => r.id === 'levelUp');
    assert.ok(row && row.available, 'Level Up is offered at the rest');
    const points = run.level.unspentPoints, strength = run.attributes.strength;
    commitGameProfileRest(reg, run, 'levelUp', { attributeId: 'strength' });
    assert.equal(run.level.unspentPoints, points - 1);
    assert.equal(run.attributes.strength, strength + 1);
});

test('a pending Core opening survives the normal save door without changing earned progression', () =>
{
    const { run } = live();
    run.prologue = { version: 2, status: 'pending', scene: 0 };
    const skills = structuredClone(run.skills);
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, createRng(run.seed));
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, JSON.stringify(saves.runStatus()));
    assert.deepEqual(loaded.prologue, run.prologue);
    assert.deepEqual(loaded.skills, skills);
});

test('Core Victory bars resume the paid slow-rate receipt and Continue acknowledges once without paying XP', () =>
{
    const { run, combat } = live();
    recordSkillXp(combat, {
        type: 'damageDealt',
        sourceId: 'player',
        targetId: combat.enemies[0].id,
        amount: 10,
        usedArmamentId: 'greatsword',
    });
    recordSkillXp(combat, { type: 'combatEnd', victory: true });
    const before = structuredClone(run.skills);
    const awards = settleConfiguredSkillProgression(reg, run, combat, { victory: true });
    const gains = combatXpGains({ awards: [awards.classAward, ...awards.trackAwards] });
    assert.equal(gains.level, 0);
    assert.equal(gains.tracks['item:blade'], awards.trackAwards[0].gained);
    assert.equal(gains.tracks['item:shield'], undefined);
    run.gameProfilePendingReward = {
        offerId: 'battle',
        source: 'combat',
        after: 'map',
        levelOffers: 0,
        victoryReceipt: { title: 'Victory', xpGains: gains, xpBefore: { tracks: before } },
    };
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, createRng(run.seed));
    const loaded = saves.loadRun(reg);
    assert.ok(loaded, saves.runStatus().reason);
    const paid = structuredClone(loaded.skills);
    const pending = loaded.gameProfilePendingReward;
    assert.throws(() =>
        acknowledgeVictoryReceipt(pending, () =>
        {
            throw Error('save refused');
        }), /save refused/);
    assert.ok(pending.victoryReceipt, 'a failed save retains the receipt');
    withKitDom(({ document }) =>
    {
        document.documentElement ??= document.body;
        document.body.classList.add('reduced-motion');
        const app = document.createElement('main');
        document.body.append(app);
        let continues = 0, refuse = true;
        MountRewards(app, {
            registries: reg,
            run: loaded,
            rewards: pending.victoryReceipt,
            receiptOnly: true,
            onDone()
            {
                // Reentrant activation during a screen transition cannot acknowledge twice.
                app.querySelector('#reward-continue').click();
                acknowledgeVictoryReceipt(pending, () =>
                {
                    if (refuse)
                    {
                        throw Error('receipt save refused');
                    }
                    return saves.saveRun(loaded, createRng(loaded.seed));
                });
                continues++;
            },
        });
        // Owner, 2026-10-27: the Core receipt draws the Character bar alone. The tracks above were still paid.
        assert.equal(app.querySelectorAll('.reward-progress-row').length, 0);
        assert.equal(app.querySelector('[role="progressbar"][data-track="class:reaver"]'), null);
        assert.equal(app.querySelector('[role="progressbar"][data-track="item:blade"]'), null);
        const done = app.querySelector('#reward-continue');
        assert.equal(done.dataset.beatAction, 'rewardContinue');
        done.click();
        assert.equal(continues, 0);
        assert.ok(pending.victoryReceipt);
        assert.match(app.querySelector('#reward-hold-copy').textContent, /receipt save refused/);
        refuse = false;
        done.click();
        done.click();
        assert.equal(continues, 1);
        assert.equal(saves.loadRun(reg).gameProfilePendingReward.victoryReceipt, undefined);
        assert.deepEqual(saves.loadRun(reg).skills, paid);
        assert.equal(
            acknowledgeVictoryReceipt(pending, () =>
            {
                throw Error('already done');
            }),
            false,
        );
    });
});

test('Core Victory receipt draws the Character bar alone and Continue still works', () =>
{
    const { run } = live();
    withKitDom(({ document }) =>
    {
        document.documentElement ??= document.body;
        document.body.classList.add('reduced-motion');
        const app = document.createElement('main');
        document.body.append(app);
        let done = 0;
        MountRewards(app, {
            registries: reg,
            run,
            receiptOnly: true,
            onDone: () => done++,
            rewards: {
                title: 'Victory',
                xpGains: { level: 40, tracks: { 'item:blade': 5, 'class:reaver': 9 } },
                xpBefore: { character: { ...run.level }, tracks: {} },
            },
        });
        assert.equal(app.querySelectorAll('.reward-progress-row').length, 1);
        assert.ok(app.querySelector('[role="progressbar"][data-track="character"]'));
        app.querySelector('#reward-continue').click();
    });
});

test('Core Victory receipt spends an earned attribute point and saves it at once', () =>
{
    const { run } = live();
    run.level.unspentPoints = 2;
    const strength = run.attributes.strength, hp = run.hp;
    withModalDom(() =>
    {
        document.documentElement ??= document.body;
        document.body.classList.add('reduced-motion');
        const app = document.createElement('main');
        document.body.append(app);
        let saves = 0;
        MountRewards(app, {
            registries: reg,
            run,
            receiptOnly: true,
            onDone()
            {},
            onPersist: () =>
            {
                saves++;
            },
            onAllocateStat: id => allocateAttributePoint(reg, run, id),
            rewards: {
                title: 'Victory',
                xpGains: { level: 10, tracks: {} },
                xpBefore: { character: { ...run.level }, tracks: {} },
            },
        });
        assert.equal(
            app.querySelector('.reward-stat-allocation'),
            null,
            'no inline allocation panel',
        );
        const open = app.querySelector('#reward-stat-points');
        assert.ok(open, 'the receipt offers the level-up button');
        open.click();
        assert.ok(document.querySelector('.cc-stat-modal'), 'the level-up modal opens');
        document.querySelector('[data-stat-id="strength"][data-stat-action="increase"]').click();
        document.querySelector('[data-stat-done]').click();
        assert.equal(run.level.unspentPoints, 1);
        assert.equal(saves, 1);
        assert.equal(Object.values(run.attributes).reduce((a, b) => a + b), 7);
        assert.equal(run.hp, hp, 'a spend does not heal');
        void strength;
    });
    // Without the callback (co-op, legacy) the section is absent.
    withKitDom(({ document }) =>
    {
        document.documentElement ??= document.body;
        document.body.classList.add('reduced-motion');
        const app = document.createElement('main');
        document.body.append(app);
        MountRewards(app, {
            registries: reg,
            run,
            receiptOnly: true,
            onDone()
            {},
            rewards: {
                title: 'Victory',
                xpGains: { level: 10, tracks: {} },
                xpBefore: { character: { ...run.level }, tracks: {} },
            },
        });
        assert.equal(app.querySelector('#reward-stat-points'), null);
    });
});

test('actual Core victory settlement persists the scaled XP receipt before offers and resumes without repayment', async () =>
{
    const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const body = (start, end) =>
        source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
    const { run, combat } = live();
    run.stats = { fightsWon: 0 };
    play(combat, 'core.strike');
    recordSkillXp(combat, { type: 'combatEnd', victory: true });
    const saves = createSaveManager(createMemoryStorage());
    const receipts = [], offers = [];
    const deps = {
        runCombatEnd,
        foldCombatPlaysEver,
        isConfiguredRun,
        configuredSkillProgression,
        configuredCharacterLevels,
        skillXpReceipt,
        skillKindOf,
        settleConfiguredSkillProgression,
        skillLevelNotices,
        combatXpReceipt,
        gameModule,
        awardLevelXp,
        combatXpGains,
        acknowledgeSkillLevelNotices,
        acknowledgeVictoryReceipt,
        silenceVictoryLevelNotices,
        configuredCharacterXpMultiplier,
        gameProfileRewardOffers,
        ArmamentRewardRule,
        ArmamentRewardStep,
        coreCardRanks,
        pendingRankUpRows,
        // Core pays the §15.3 stone door too since #2392; a normal pool pays 0 and writes its claim.
        grantSmithingReward,
        smithingRewardId,
        // The one victory screen (W2-E): the combined door asks VictorySpoils for its strip; a marker stands in for it here.
        VictorySpoils: (_registries, _run, receipt) => ({ spoilsFor: receipt }),
        // The header purse sync draws nothing without a document.
        SyncHudCinders: () =>
        {},
        StampOfferKey,
    };
    const make = run =>
        new Function(
            'deps',
            'run',
            'combat',
            'registries',
            'saves',
            'receipts',
            'offers',
            `
    const { ${Object.keys(deps).join(', ')} } = deps;
    const activeSlot = 1, rng = combat.rng, app = { querySelector() { return null; } }; let xpCombat = combat;
    const persist = () => saves.saveRun(run, rng);
    const persistOrWarn = () => { persist(); return true; }, persistContinuing = () => { persistOrWarn(); };
    const audio = {}, sfx = { play() {} }, sendLanStatus = () => {};
    const rollLevelChoices = () => [], victoryTitle = () => 'VICTORY', victoryBeat = async () => {};
    const applyAfterCombatRecovery = () => {};
    const rollRuneReward = () => 0;
    const showFinishedRun = () => { throw Error('ordinary victory must not finish the run'); };
    const showMap = () => {}, advanceAct = () => {};
    const MountRewards = (_app, model) => receipts.push(model);
    const mountGameProfileLevelUp = () => { throw Error('small award must not cross levels'); };
    const deckDoors = () => ({});
    const MountGameProfileOffers = (_app, model) => offers.push(model);
    const transactReward = (_run, _offerId, change) => { change(); persist(); }, deckEditBounds = () => ({ max: 30 });
    ${body('async function onCombatEnd(', '\n// ---- non-combat nodes')}
    ${body('function beginGameProfileReward(', '\nfunction showShop(')}
    return { settle: () => onCombatEnd('victory', combat, { pool: 'normal', enemies: ['wanderingSoldier'] }), resume: showGameProfileReward };
  `,
        )(deps, run, combat, reg, saves, receipts, offers);
    const main = make(run);
    await main.settle();
    assert.equal(receipts.length, 0, 'a receipt with an offer opens no receipt screen of its own');
    assert.equal(offers.length, 1, 'the victory receipt and the offer are ONE door');
    assert.equal(offers[0].title, 'VICTORY');
    assert.ok(
        offers[0].spoils?.spoilsFor?.xpGains,
        'the door carries the spoils strip built from the saved receipt',
    );
    const paid = structuredClone(run.skills);
    const saved = saves.loadRun(reg);
    assert.ok(saved, saves.runStatus().reason);
    const gain = saved.gameProfilePendingReward.victoryReceipt.xpGains;
    assert.equal(gain.level, 0);
    assert.equal(gain.tracks['item:blade'], paid['item:blade'].xp);
    assert.equal(gain.tracks['class:reaver'], paid['class:reaver'].xp);
    assert.equal(gain.tracks['item:shield'], undefined);
    await main.settle();
    assert.equal(offers.length, 1, 'duplicate combat callback cannot pay or reopen');
    const resumed = make(saved);
    resumed.resume();
    assert.equal(offers.length, 2, 'a reload resumes the same combined door');
    assert.equal(
        offers[1].spoils.spoilsFor.xpGains.tracks['item:blade'],
        paid['item:blade'].xp,
        'with the same saved receipt',
    );
    assert.equal(receipts.length, 0);
    // Leaving the door acknowledges the receipt in the same save and runs what follows (here: the map, nothing else owed).
    offers[1].onContinue();
    assert.equal(saves.loadRun(reg).gameProfilePendingReward?.victoryReceipt, undefined);
    assert.deepEqual(saved.skills, paid, 'XP is never paid twice');
    assert.equal(receipts.length, 0, 'no receipt screen after the choice');
});

test('a won Core fight silences level notices after the receipt; a defeat keeps them', async () =>
{
    const { silenceVictoryLevelNotices } = await import('../src/model/gameProfileProgression.js');
    const won = { after: 'map', progression: [{ skillId: 'item:blade' }] };
    assert.equal(silenceVictoryLevelNotices(won), true);
    assert.equal(won.progression, undefined);
    const lost = { after: 'defeat', progression: [{ skillId: 'item:blade' }] };
    assert.equal(silenceVictoryLevelNotices(lost), false);
    assert.equal(lost.progression.length, 1);
    assert.equal(silenceVictoryLevelNotices({ after: 'map' }), false);
});

test('Core pays character XP at the authored 1.5 rate and a snapshot without the key keeps 1', async () =>
{
    const { configuredCharacterXpMultiplier } = await import(
        '../src/model/gameProfileProgression.js'
    );
    assert.equal(gameModule(profile, 'progression').characterXpMultiplier, 1.5);
    assert.equal(
        configuredCharacterXpMultiplier({
            gameProfile: { modules: { progression: { mode: 'configured' } } },
        }),
        1,
    );
    assert.equal(
        configuredCharacterXpMultiplier({
            gameProfile: { modules: { progression: { characterXpMultiplier: 99 } } },
        }),
        10,
    );
    assert.equal(gameModule(profile, 'progression').classXpMultiplier, 1);
    assert.equal(gameModule(profile, 'progression').weaponXpMultiplier, 1);
});

test('main.js stamps playsEver when a fight opens and folds it when the fight ends', () =>
{
    const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    const open = source.indexOf('const combat = savedSnapshot ? restoreCombatSnapshot');
    assert.ok(
        open > 0 && source.indexOf('stampCombatPlaysEver(run, combat)', open) > open,
        'a fight opened or restored in main.js is stamped',
    );
    assert.ok(
        source.indexOf('stampCombatPlaysEver(run, combat)', open)
            < source.indexOf('if (combat.combatExpansionVersion === 2) {', open),
        'the stamp lands before the fight is used',
    );
    const end = source.indexOf('async function onCombatEnd(');
    assert.ok(
        source.indexOf('foldCombatPlaysEver(run, combat)', end)
            > source.indexOf('runCombatEnd(run, combat)', end),
        'the fold follows runCombatEnd',
    );
});
