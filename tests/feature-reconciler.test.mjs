import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyFeatureReplacement,
    BuildActiveFeatureManifest,
    RECONCILE_STATUS,
    ReconcileCard,
    ReconcileContentBatch,
    ReconcileEquipment,
    SanitizeCardForRuntime,
    SuggestFeatureReplacements,
} from '../src/model/featureReconciler.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries } from '../src/model/registries.js';
import { contentBundle } from '../src/content/index.js';
import { relicInRewardPool } from '../src/model/schemas.js';
import { rollCardRewardIds } from '../src/engine/encounters.js';
import { createRng } from '../src/model/rng.js';
import { scoring } from '../src/content/generated/scoring.js';

test('BuildActiveFeatureManifest cascades requires and disables ops when poise is off', () =>
{
    const manifest = BuildActiveFeatureManifest({
        systemModules: { stagger: { poise: false } },
    });
    assert.equal(manifest.inactiveFeatures.has('poise'), true);
    assert.equal(manifest.inactiveFeatures.has('barrier'), true, 'barrier requires poise');
    assert.equal(manifest.inactiveOps.has('poiseDamage'), true);
    assert.equal(manifest.inactiveOps.has('gainPoise'), true);
    assert.equal(manifest.inactiveOps.has('restorePoise'), true);
    assert.equal(manifest.inactiveOps.has('gainBarrier'), true);
    assert.equal(manifest.activeOps.has('block'), true);
    assert.equal(manifest.activeOps.has('damage'), true);
});

test('ReconcileCard strips unlisted features, keeps operational cards, and isolates 0-effect cards', () =>
{
    const manifest = BuildActiveFeatureManifest({
        systemModules: { stagger: { poise: false } },
        attributes: [
            { id: 'might' },
            { id: 'agility' },
            { id: 'con' },
            { id: 'mind' },
        ],
    });

    const mixedCard = {
        id: 'fixtureMixedStrike',
        name: 'Mixed Hit',
        effects: [
            { op: 'damage', target: 'enemy', amount: 6 },
            { op: 'poiseDamage', target: 'enemy', amount: 3 },
        ],
        upgrade: {
            effects: [
                { op: 'damage', target: 'enemy', amount: 8 },
                { op: 'poiseDamage', target: 'enemy', amount: 4 },
            ],
        },
    };
    const mixed = ReconcileCard(mixedCard, manifest);
    assert.equal(mixed.status, RECONCILE_STATUS.modified);
    assert.equal(mixed.changed, true);
    assert.equal(mixed.card.effects.length, 1);
    assert.equal(mixed.card.effects[0].op, 'damage');
    assert.equal(mixed.card.upgrade.effects.length, 1);
    assert.equal(mixed.removed.length, 2);
    assert.equal(mixed.removed[0].category, 'offense');

    const poiseOnlyCard = {
        id: 'fixturePoiseOnly',
        name: 'Guard Stance',
        effects: [{ op: 'gainPoise', target: 'self', amount: 5 }],
    };
    const broken = ReconcileCard(poiseOnlyCard, manifest);
    assert.equal(broken.status, RECONCILE_STATUS.nonOperational);
    assert.equal(broken.card.effects.length, 0);
    assert.equal(broken.reasons.some((r) => r.includes('No operational effects')), true);

    const oldStatCard = {
        id: 'fixtureOldStat',
        name: 'Focus Wisdom',
        effects: [{ op: 'changeAttribute', target: 'self', attribute: 'wisdom', amount: 2 }],
    };
    const statBroken = ReconcileCard(oldStatCard, manifest);
    assert.equal(statBroken.status, RECONCILE_STATUS.nonOperational);
    assert.equal(statBroken.reasons.some((r) => r.includes('wisdom')), true);
});

test('ReconcileEquipment audits both direct gear and Studio raw wrappers', () =>
{
    const manifest = BuildActiveFeatureManifest({
        systemModules: { stagger: { poise: false } },
        attributes: [{ id: 'might' }, { id: 'agility' }, { id: 'con' }, { id: 'mind' }],
    });
    const directGear = {
        id: 'fixturePoiseBlade',
        modifiers: [{ target: 'stat.strength', delta: 2 }],
        triggers: [{ on: 'damageDealt', do: [{ op: 'poiseDamage', amount: 2 }] }],
    };
    const res1 = ReconcileEquipment(directGear, manifest);
    assert.equal(res1.status, RECONCILE_STATUS.nonOperational);
    assert.equal(res1.removed.length, 2);

    const studioWrapper = {
        key: 'weapon:fixtureClub',
        name: 'Fixture Club',
        raw: {
            id: 'fixtureClub',
            modifiers: [{ target: 'stat.might', delta: 1 }],
            triggers: [{
                on: 'damageDealt',
                do: [
                    { op: 'poiseDamage', amount: 2 },
                    { op: 'applyStatus', status: 'bleed', stacks: 1 },
                ],
            }],
        },
    };
    const res2 = ReconcileEquipment(studioWrapper, manifest);
    assert.equal(res2.status, RECONCILE_STATUS.modified);
    assert.equal(res2.item.raw.triggers[0].do.length, 1);
    assert.equal(res2.item.raw.triggers[0].do[0].op, 'applyStatus');

    const batch = ReconcileContentBatch([], [directGear, studioWrapper], manifest);
    assert.equal(batch.changedItems, 2);
    assert.equal(batch.nonOperationalItems, 1);
    assert.ok(batch.byFeature.some((f) => f.id === 'poiseDamage'));
});

test('SuggestFeatureReplacements ranks by category + tags and scales by scoring weights', () =>
{
    const manifest = BuildActiveFeatureManifest({
        systemModules: { stagger: { poise: false } },
    });
    const card = {
        id: 'fixtureBarrierCard',
        effects: [{ op: 'gainPoise', target: 'self', amount: 6 }],
    };
    const rec = ReconcileCard(card, manifest);
    const suggestions = SuggestFeatureReplacements(rec.removed[0], manifest, scoring);
    assert.ok(suggestions.length > 0);
    assert.equal(suggestions[0].sameCategory, true, 'top suggestion is in same defense category');
    assert.equal(suggestions[0].category, 'defense');
    const blockOption = suggestions.find((s) => s.id === 'block');
    assert.ok(blockOption, 'block is suggested as active defense replacement');
    assert.equal(blockOption.sameCategory, true);
    assert.ok(blockOption.sharedTags.includes('defense'));
    assert.ok(blockOption.sharedTags.includes('guard'));
    assert.equal(blockOption.rawAmount, 6);
    assert.ok(blockOption.scaledAmount >= 1);

    const replacedScaled = ApplyFeatureReplacement(card, rec.removed[0], blockOption, {
        matchPowerScore: true,
    });
    assert.equal(replacedScaled.changed, true);
    assert.equal(replacedScaled.card.effects[0].op, 'block');
    assert.equal(replacedScaled.card.effects[0].amount, blockOption.scaledAmount);

    const replacedRaw = ApplyFeatureReplacement(card, rec.removed[0], blockOption, {
        matchPowerScore: false,
    });
    assert.equal(replacedRaw.card.effects[0].amount, 6);

    // Works post-strip too when the old effect was already removed.
    const replacedPostStrip = ApplyFeatureReplacement(rec.card, rec.removed[0], blockOption, {
        matchPowerScore: false,
    });
    assert.equal(replacedPostStrip.card.effects.length, 1);
    assert.equal(replacedPostStrip.card.effects[0].op, 'block');
});

test('Runtime bindGameProfileRegistries auto-strips unlisted features and skips disabled/non-op cards in pools', () =>
{
    const cardsMap = new Map([
        ['fixtureGood', {
            id: 'fixtureGood',
            name: 'Good Card',
            rarity: 'common',
            class: 'reaver',
            effects: [
                { op: 'damage', target: 'enemy', amount: 6 },
                { op: 'poiseDamage', target: 'enemy', amount: 3 },
            ],
        }],
        ['fixtureDisabled', {
            id: 'fixtureDisabled',
            name: 'Quarantined Card',
            rarity: 'common',
            class: 'reaver',
            disabled: true,
            effects: [{ op: 'damage', target: 'enemy', amount: 5 }],
        }],
        ['fixtureEmptyAfterStrip', {
            id: 'fixtureEmptyAfterStrip',
            name: 'Poise Only',
            rarity: 'common',
            class: 'reaver',
            effects: [{ op: 'gainPoise', target: 'self', amount: 4 }],
        }],
    ]);
    const fakeRegistries = {
        balance: {
            rewards: {
                cardChoices: 3,
                rarityWeights: { normal: { common: 100 } },
                elementAffinityWeight: 1,
            },
        },
        classes: {
            get: () => ({
                cardPool: ['fixtureGood', 'fixtureDisabled', 'fixtureEmptyAfterStrip'],
            }),
        },
        cards: {
            type: 'card',
            size: cardsMap.size,
            has: (id) => cardsMap.has(id),
            ids: () => [...cardsMap.keys()],
            get: (id) => cardsMap.get(id),
            all: () => [...cardsMap.values()],
        },
        ruleActions: [
            { id: 'damage', words: 'deal damage', scope: 'combat', category: 'offense', tags: ['damage'] },
            { id: 'block', words: 'gain Block', scope: 'combat', category: 'defense', tags: ['defense'] },
        ],
    };
    const bound = bindGameProfileRegistries(fakeRegistries, 'core');
    const sanitized = bound.cards.get('fixtureGood');
    assert.equal(sanitized.effects.length, 1, 'runtime auto-strips poiseDamage');
    assert.equal(sanitized.effects[0].op, 'damage');
    assert.equal(bound.cards.isOperational('fixtureGood'), true);
    assert.equal(bound.cards.isOperational('fixtureDisabled'), false);
    assert.equal(bound.cards.isOperational('fixtureEmptyAfterStrip'), false);

    const picks = rollCardRewardIds(bound, createRng('reconcile-seed'), {
        classId: 'reaver',
        pool: 'normal',
    });
    assert.deepEqual(picks, ['fixtureGood'], 'reward roll excludes quarantined and non-op cards');

    // SanitizeCardForRuntime fast-path preserves identity when unrestricted & strips explicit subsets.
    const openManifest = BuildActiveFeatureManifest({
        systemModules: { stagger: { poise: true } },
    });
    const same = SanitizeCardForRuntime(cardsMap.get('fixtureGood'), openManifest);
    assert.equal(same, cardsMap.get('fixtureGood'));

    const subsetManifest = BuildActiveFeatureManifest({
        actions: [{ id: 'damage', words: 'deal damage', scope: 'combat', category: 'offense', tags: ['damage'] }],
    });
    assert.equal(subsetManifest.hasRestrictions, true);
    const subsetCard = SanitizeCardForRuntime(cardsMap.get('fixtureGood'), subsetManifest);
    assert.equal(subsetCard.effects.length, 1);
    assert.equal(subsetCard.effects[0].op, 'damage');
});

test('Review hardening: shipped core profile has 0 false nonOperational cards, upgrade scaling, branches & quarantine', () =>
{
    const coreProfile = resolveGameProfile('core');
    const realBound = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, coreProfile)),
        coreProfile,
    );
    const nonOpShipped = realBound.cards.ids().filter((id) => !realBound.cards.isOperational(id));
    assert.deepEqual(nonOpShipped, [], 'all shipped Core cards remain operational (built-in stances honored)');
    assert.equal(Object.isFrozen(realBound.cards.get(realBound.cards.ids()[0])), true);

    assert.equal(relicInRewardPool({ id: 'r1', pool: 'reward', disabled: true }), false);
    assert.equal(relicInRewardPool({ id: 'r2', pool: 'reward' }), true);

    // Upgrade scaling preserved on pre-strip replace + post-strip upgrade path respected + branch recursion.
    const manifest = BuildActiveFeatureManifest({ systemModules: { stagger: { poise: false } } });
    const card = {
        id: 'fixtureUpgradeCard',
        effects: [{ op: 'gainPoise', target: 'self', amount: 4, if: { p: 'inStance', stance: 'fixtureGuard' } }],
        upgrade: {
            effects: [{
                op: 'branch',
                then: [{ op: 'gainPoise', target: 'self', amount: 8 }],
            }],
        },
    };
    const rec = ReconcileCard(card, manifest);
    const blockChoice = SuggestFeatureReplacements(rec.removed[0], manifest, scoring)
        .find((c) => c.id === 'block');
    const preReplaced = ApplyFeatureReplacement(card, rec.removed[0], blockChoice, {
        matchPowerScore: false,
    });
    assert.equal(preReplaced.card.effects[0].amount, 4);
    assert.deepEqual(preReplaced.card.effects[0].if, { p: 'inStance', stance: 'fixtureGuard' });
    assert.equal(preReplaced.card.upgrade.effects[0].then[0].op, 'block');
    assert.equal(preReplaced.card.upgrade.effects[0].then[0].amount, 8);

    // Post-strip upgrade.effects replacement inserts into upgrade.effects (not base effects).
    const upRemoved = { ...rec.removed[0], path: 'upgrade.effects' };
    const stripped = { id: 'fixturePostStrip', effects: [{ op: 'damage', amount: 5 }], upgrade: { effects: [] } };
    const postReplaced = ApplyFeatureReplacement(stripped, upRemoved, blockChoice, {
        matchPowerScore: false,
    });
    assert.equal(postReplaced.card.effects.length, 1);
    assert.equal(postReplaced.card.upgrade.effects.length, 1);
    assert.equal(postReplaced.card.upgrade.effects[0].op, 'block');

    // Negative drawback ops are excluded from positive suggestions.
    const allSuggestions = SuggestFeatureReplacements(rec.removed[0], manifest, scoring);
    assert.equal(allSuggestions.some((s) => s.id === 'loseHp'), false);

    // Null/empty inputs never throw.
    assert.ok(BuildActiveFeatureManifest(null));
    assert.equal(BuildActiveFeatureManifest({ attributes: [] }).activeAttributes.size, 0);
    assert.equal(ReconcileContentBatch(null, null, manifest).totalChanged, 0);
    assert.equal(ApplyFeatureReplacement(card, rec.removed[0], blockChoice, null).changed, true);
});
