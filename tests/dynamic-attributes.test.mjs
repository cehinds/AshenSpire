// tests/dynamic-attributes.test.mjs — Milestone 1 verification:
// dynamic attributes (Might/Agility/Constitution/Mind), derived formula bindings,
// triggered attribute rules in live combat, legacy 5->4 save migration, and zero dangling keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createRng } from '../src/engine/rng.js';
import { dispatch } from '../src/engine/combat.js';
import { statRowValue, resolvedRuleRow } from '../src/model/derivedStats.js';
import { normalizeRunAttributes } from '../src/model/attributes.js';
import { attributeMigrationConfig } from '../src/content/generated/attributeMigrationConfig.js';
import {
    BuildIdentityMigrationPlan,
    MergeNumericValues,
    NormalizeMigrationPlan,
    PlanAttributeMigration,
} from '../src/model/attributeMigration.js';
import { gameProfileStatOptions } from '../src/model/gameProfileRun.js';
import {
    ClearSystemsDraft,
    LoadSystemsDraft,
    SaveSystemsDraft,
} from '../tools/score-studio/studio/kit/systemsDraft.js';
import { CreateSystemsStore } from '../tools/score-studio/studio/kit/systemsStore.js';
import { ReadMigrationFileSet } from '../tools/attribute-migrate.mjs';

function buildRegistries(attrOverride = null)
{
    const profile = Profile.resolveGameProfile('default');
    const bundle = attrOverride
        ? { ...contentBundle, attributes: attrOverride }
        : contentBundle;
    return Profile.bindGameProfileRegistries(
        createRegistries(Profile.applyGameProfileToContent(bundle, profile)),
        profile,
    );
}

test('Milestone 1: active attributes are strictly Might, Agility, Constitution, Mind with zero legacy keys', () =>
{
    const registries = buildRegistries();
    assert.deepEqual(
        registries.attributes.ids(),
        ['might', 'agility', 'constitution', 'mind'],
    );
    const filesMap = ReadMigrationFileSet();
    const preview = PlanAttributeMigration(filesMap, {
        targetAttributes: registries.attributes.all(),
        mappings: [
            { from: ['strength'], to: 'might', policy: 'max' },
            { from: ['dexterity'], to: 'agility', policy: 'max' },
            { from: ['constitution'], to: 'constitution', policy: 'max' },
            { from: ['wisdom', 'intelligence'], to: 'mind', policy: 'max' },
        ],
    });
    assert.equal(preview.summary.danglingCount, 0, JSON.stringify(preview.danglingLegacy));
});

test('Milestone 1: passive stat formula bindings match Might (+dmg), Agility (+block), Constitution (+10 HP), Mind (+MP)', () =>
{
    const registries = buildRegistries();
    const baseAttrs = { might: 1, agility: 1, constitution: 1, mind: 1 };
    const highAttrs = { might: 4, agility: 5, constitution: 3, mind: 6 };

    const arDiff = statRowValue(resolvedRuleRow(registries.derivedStatRules, 'ar'), { attributes: highAttrs, level: 1 }).value
        - statRowValue(resolvedRuleRow(registries.derivedStatRules, 'ar'), { attributes: baseAttrs, level: 1 }).value;
    const drDiff = statRowValue(resolvedRuleRow(registries.derivedStatRules, 'dr'), { attributes: highAttrs, level: 1 }).value
        - statRowValue(resolvedRuleRow(registries.derivedStatRules, 'dr'), { attributes: baseAttrs, level: 1 }).value;
    const hpDiff = statRowValue(resolvedRuleRow(registries.derivedStatRules, 'hp'), { attributes: highAttrs, level: 1 }).value
        - statRowValue(resolvedRuleRow(registries.derivedStatRules, 'hp'), { attributes: baseAttrs, level: 1 }).value;
    const mpDiff = statRowValue(resolvedRuleRow(registries.derivedStatRules, 'mana'), { attributes: highAttrs, level: 1 }).value
        - statRowValue(resolvedRuleRow(registries.derivedStatRules, 'mana'), { attributes: baseAttrs, level: 1 }).value;

    assert.equal(arDiff, 3, 'Might adds +1 Damage bonus per point');
    assert.equal(drDiff, 4, 'Agility adds +1 Block bonus per point');
    assert.equal(hpDiff, 20, 'Constitution adds +10 Max HP per point');
    assert.equal(mpDiff, 5, 'Mind adds +1 Max MP per point');
});

test('Milestone 1: custom triggered rule on Mind ("play Spell -> gain Block equal to Mind") fires in combat', () =>
{
    const customAttrs = structuredClone(contentBundle.attributes);
    const mind = customAttrs.find(attr => attr.id === 'mind');
    mind.triggeredRules = [
        {
            id: 'mind_spell_block',
            name: 'Arcane Ward',
            enabled: true,
            when: 'cardPlayed',
            if: { cardType: 'spell' },
            limit: {},
            odds: { chancePct: 100 },
            do: [
                {
                    op: 'block',
                    target: 'self',
                    scaleByAttribute: true,
                    scale: 1,
                    flat: 0,
                },
            ],
        },
    ];
    const registries = buildRegistries(customAttrs);
    const run = createRunState({
        registries,
        classId: 'starseer',
        seed: 42,
        profileMeta: {
            gameProfileUnlocks: {
                [registries.gameProfile.id]: { completedRunIds: ['a', 'b', 'c'] },
            },
        },
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(42),
        enemyIds: ['wanderingSoldier'],
    });
    dispatch(combat, { type: 'setReactions', enabled: false });
    // Put a playable spell card in hand and give player enough resources to cast it
    const spellDef = registries.cards.all().find(card =>
        card && (card.abilityKind === 'spell' || card.type === 'spell' || card.damageSchool === 'magic' || card.manaCost > 0));
    assert.ok(spellDef, 'Expected at least one spell card in registry');
    const instanceId = 'test_spell_1';
    combat.piles.hand.unshift({ instanceId, cardId: spellDef.id, upgraded: false });
    combat.player.energy = 10;
    combat.player.stamina = 10;
    combat.player.mana = 10;
    const mindValue = combat.player.attributes.mind;
    assert.ok(mindValue > 0, 'Starseer should have positive Mind');
    const blockBefore = combat.player.block || 0;
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: instanceId,
        targetId: combat.enemies[0].id,
    });
    const blockAfter = combat.player.block || 0;
    assert.ok(
        blockAfter >= blockBefore + mindValue,
        `Expected block to increase by at least Mind (${mindValue}); before=${blockBefore}, after=${blockAfter}`,
    );
});

test('Milestone 1: legacy 5-attribute run save migrates cleanly via WIS + INT -> Mind (max policy)', () =>
{
    const registries = buildRegistries();
    const legacyRun = {
        class: 'starseer',
        attributeMode: 'lean',
        attributes: {
            strength: 1,
            dexterity: 1,
            constitution: 1,
            wisdom: 2,
            intelligence: 3,
        },
        attributeModeSnapshot: {
            id: 'lean',
            label: 'Standard',
            baseline: 1,
            bonusPool: 3,
            minimum: 1,
            maximum: 4,
            belowBaseline: 'allow',
            redistribution: 'fixedTotal',
        },
    };
    normalizeRunAttributes(legacyRun, registries);
    assert.deepEqual(legacyRun.attributes, {
        might: 1,
        agility: 1,
        constitution: 1,
        mind: 3,
    });
});

test('Milestone 1: MergeNumericValues honors all five explicit merge policies', () =>
{
    const pair = [
        { id: 'wisdom', value: 2 },
        { id: 'intelligence', value: 4 },
    ];
    assert.equal(MergeNumericValues(pair, 'max'), 4);
    assert.equal(MergeNumericValues(pair, 'sum'), 6);
    assert.equal(MergeNumericValues(pair, 'average'), 3);
    assert.equal(MergeNumericValues(pair, 'weighted', { wisdom: 3, intelligence: 1 }), 3);
    assert.equal(MergeNumericValues(pair, 'reset', null, 1), 1);
});

test(
    'Enhancement: gameProfileStatOptions respects derivedStatRules (rulesetVersion >= 9)',
    () =>
    {
        const registries = buildRegistries();
        const run = createRunState({
            registries,
            classId: 'reaver',
            seed: 42,
        });
        const opts = gameProfileStatOptions(run, { existing: true });
        assert.equal(
            opts.explicitOverride,
            undefined,
            'rulesetVersion >= 9 avoids clobbering derivedStatRules with packs/core/stats.json',
        );
        assert.equal(opts.existing, true);
    },
);

test('Enhancement: systemsDraft persists, restores, and clears crash-safe drafts', () =>
{
    const mem = new Map();
    const prev = globalThis.localStorage;
    globalThis.localStorage = {
        getItem: key => mem.get(key) ?? null,
        setItem: (key, val) => mem.set(key, String(val)),
        removeItem: key => mem.delete(key),
    };
    try
    {
        assert.equal(SaveSystemsDraft('testPanel', { count: 4 }), true);
        const loaded = LoadSystemsDraft('testPanel');
        assert.deepEqual(loaded.payload, { count: 4 });
        ClearSystemsDraft('testPanel');
        assert.equal(LoadSystemsDraft('testPanel'), null);
    }
    finally
    {
        globalThis.localStorage = prev;
    }
});

test(
    'Refactor: CreateSystemsStore manages undo, redo, revert, and crash-safe draft lifecycle',
    () =>
{
    const mem = new Map();
    const prev = globalThis.localStorage;
    const draftKey = 'fixtureStoreDraft';
    const initialValue = 1;
    const secondValue = 2;
    const thirdValue = 3;
    globalThis.localStorage = {
        getItem: key => mem.get(key) ?? null,
        setItem: (key, val) => mem.set(key, String(val)),
        removeItem: key => mem.delete(key),
    };
    try
    {
        const state = {
            value: initialValue,
            undoStack: [],
            redoStack: [],
            baseline: null,
            dirty: false,
        };
        const store = CreateSystemsStore({
            draftKey,
            state,
            snapshot: () => ({ value: state.value }),
            isValidDraft: payload => Number.isFinite(payload?.value),
        });
        store.markBaseline();
        store.pushUndo();
        state.value = secondValue;
        store.pushUndo();
        state.value = thirdValue;
        assert.equal(store.undo(), true);
        assert.equal(state.value, secondValue);
        assert.equal(store.redo(), true);
        assert.equal(state.value, thirdValue);
        assert.equal(store.revert(), true);
        assert.equal(state.value, initialValue);
        assert.equal(state.dirty, false);
        assert.equal(LoadSystemsDraft(draftKey), null);
    }
    finally
    {
        globalThis.localStorage = prev;
    }
});

test('Refactor: BuildIdentityMigrationPlan and NormalizeMigrationPlan build valid N->M plans', () =>
{
    const registries = buildRegistries();
    const attrs = registries.attributes.all();
    const sourceAttr = attrs[attrs.length - 1];
    const syntheticTarget = {
        id: `${sourceAttr.id}Echo`,
        label: `${sourceAttr.label} Echo`,
        shortLabel: `${sourceAttr.shortLabel}E`,
    };
    const plan = BuildIdentityMigrationPlan(attrs);
    assert.equal(plan.mappings.length, attrs.length);
    plan.mappings.push({
        from: [sourceAttr.id],
        to: syntheticTarget.id,
        label: syntheticTarget.label,
        shortLabel: syntheticTarget.shortLabel,
        policy: attributeMigrationConfig.defaultPolicy,
    });
    const nextAttrs = NormalizeMigrationPlan(plan, attrs);
    const created = nextAttrs.find(attr => attr.id === syntheticTarget.id);
    assert.ok(created, 'Expected normalized plan to contain the added target attribute');
    assert.equal(created.shortLabel, syntheticTarget.shortLabel);
});
