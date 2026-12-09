// Master tags active/inactive state and live propagation across generators, pool form,
// Add Feature picker, Trigger tag choices, Effects status choices, and Card Inspector fields.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    DisabledTagSet,
    ExpandCustomTags,
    IsTagActive,
    SetActiveCustomTags,
} from '../src/model/customTags.js';
import { GenerateCardBatch } from '../src/model/cardGenerator.js';
import { MeasurePoolShape, PlanCardPoolInputs } from '../src/model/cardPoolPlan.js';

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= { search: '', pathname: '/tools/score-studio/' };
globalThis.addEventListener ??= () => {};

const {
    ActiveBatchCampChoices,
    ActiveCampChoices,
    ActiveCardTypeChoices,
    ActiveKeywordChoices,
    ActiveRangeChoices,
    ActiveRiderEffectChoices,
    ActiveSchoolChoices,
    ActiveStatusChoices,
    ActiveTargetingChoices,
    IsAreaTargetingActive,
    MasterTagCatalog,
} = await import('../tools/score-studio/studio/activeTags.js');
const { EffectOptions, TagOptions } = await import(
    '../tools/score-studio/studio/addFeatureList.js',
);
const { TagChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggerTagChoices.js',
);
await import('../tools/score-studio/studio/cardEdit.js');
const { StatusChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/effectsViewModel.js',
);
const { FieldChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/cardViewModel.js',
);
const { PercentGroups, RenderPoolForm } = await import(
    '../tools/score-studio/cardPoolForm.js',
);

afterEach(() =>
{
    SetActiveCustomTags(null);
});

test('MasterTagCatalog lists active and inactive built-in, status, effect, and custom tags', () =>
{
    SetActiveCustomTags({
        disabledTags: [
            'school:illusion',
            'status:burn',
            'effect:poise',
        ],
        tags: [
            {
                id: 'school:blood',
                name: 'Blood Magic',
                enabled: true,
                members: ['blood'],
                effects: [],
                triggers: [
                    {
                        on: 'cardPlayed',
                        do: [{ op: 'draw', target: 'self', amount: 1 }],
                    },
                ],
            },
            {
                id: 'custom:dormant',
                name: 'Dormant Tag',
                enabled: false,
                members: ['heavy'],
                effects: [{ op: 'draw', target: 'self', amount: 1 }],
            },
        ],
    });

    const catalog = MasterTagCatalog();
    const byId = new Map(catalog.map(entry => [entry.id, entry]));

    assert.equal(byId.get('school:illusion')?.active, false);
    assert.equal(byId.get('school:fire')?.active, true);
    assert.equal(byId.get('status:burn')?.active, false);
    assert.equal(byId.get('effect:poise')?.active, false);
    assert.equal(byId.get('school:blood')?.active, true);
    assert.equal(byId.get('school:blood')?.isCustom, true);
    assert.equal(byId.get('school:blood')?.triggers.length, 1);
    assert.equal(byId.get('custom:dormant')?.active, false);
});

test('ExpandCustomTags ignores inactive custom tags and respects disabledTags', () =>
{
    const config = {
        disabledTags: ['custom:offByList'],
        tags: [
            {
                id: 'custom:offByFlag',
                enabled: false,
                members: ['heavy'],
                effects: [{ op: 'draw', target: 'self', amount: 1 }],
                triggers: [{ on: 'cardPlayed', do: [{ op: 'draw', target: 'self', amount: 1 }] }],
            },
            {
                id: 'custom:offByList',
                enabled: true,
                members: ['blade'],
                effects: [{ op: 'heal', target: 'self', amount: 2 }],
            },
        ],
    };
    assert.equal(IsTagActive('custom:offByFlag', config), false);
    assert.equal(IsTagActive('custom:offByList', config), false);
    assert.ok(DisabledTagSet(config).has('custom:offByFlag'));

    const card = {
        id: 'test.card',
        tags: ['custom:offByFlag', 'custom:offByList'],
        effects: [{ op: 'damage', target: 'enemy', amount: 4 }],
    };
    const expanded = ExpandCustomTags(card, config);
    assert.equal(expanded.effects.length, 1);
    assert.equal(expanded.triggers, undefined);
});

test('toggling tags off updates Generate cards form, pickers, Inspector, and planned pools', () =>
{
    SetActiveCustomTags({
        disabledTags: [
            'school:illusion',
            'school:earth',
            'camp:spell',
            'range:reach',
            'targeting:area',
            'lifecycle.ethereal',
            'status:crimsonBlight',
            'effect:poise',
            'maneuver:smash',
        ],
        tags: [
            {
                id: 'school:fire',
                name: 'Pyromancy',
            },
            {
                id: 'school:blood',
                name: 'Hemomancy',
                enabled: true,
            },
        ],
    });

    const schools = ActiveSchoolChoices();
    const schoolIds = schools.map(entry => entry.id);
    assert.ok(!schoolIds.includes('illusion'));
    assert.ok(!schoolIds.includes('earth'));
    assert.ok(schoolIds.includes('blood'));
    assert.equal(schools.find(entry => entry.id === 'fire')?.label, 'Pyromancy');

    const camps = ActiveCampChoices().map(entry => entry.id);
    assert.deepEqual(camps, ['martial']);
    assert.deepEqual(ActiveBatchCampChoices().map(entry => entry.id), ['physical']);

    const ranges = ActiveRangeChoices().map(entry => entry.id);
    assert.deepEqual(ranges, ['melee']);

    const types = ActiveCardTypeChoices().map(entry => entry.id);
    assert.ok(!types.includes('smash'));

    const keywords = ActiveKeywordChoices().map(entry => entry.id);
    assert.ok(!keywords.includes('ethereal'));

    const statuses = ActiveStatusChoices().map(entry => entry.id);
    assert.ok(!statuses.includes('crimsonBlight'));

    const effects = ActiveRiderEffectChoices().map(entry => entry.id);
    assert.ok(!effects.includes('poise'));

    assert.equal(IsAreaTargetingActive(), false);
    assert.deepEqual(ActiveTargetingChoices().map(entry => entry.id), ['single']);

    // RenderPoolForm reflects every live change
    const formCtx = {
        maxRank: 5,
        classes: ['colorless'],
        schools,
        camps: ActiveCampChoices(),
        types: ActiveCardTypeChoices(),
        ranges: ActiveRangeChoices(),
        effects: ActiveRiderEffectChoices(),
        statuses: ActiveStatusChoices(),
        keywords: ActiveKeywordChoices(),
        areaEnabled: IsAreaTargetingActive(),
    };
    const html = RenderPoolForm(MeasurePoolShape([], {
        schools: schoolIds,
        camps,
        types,
        ranges,
        effects,
        statuses,
        keywords,
    }), formCtx);
    assert.ok(html.includes('Pyromancy'));
    assert.ok(html.includes('Hemomancy'));
    assert.ok(!html.includes('data-count-school="illusion"'));
    assert.ok(!html.includes('data-count-camp="magic"'));
    assert.ok(!html.includes('data-key="poise"'));
    assert.ok(!html.includes('data-key="crimsonBlight"'));
    assert.ok(!html.includes('data-key="ethereal"'));
    assert.ok(!html.includes('data-odds="areaOdds"'));

    // PercentGroups reflects dynamic ranges and types
    const groups = PercentGroups(5, formCtx);
    assert.deepEqual(groups.find(g => g.key === 'range')?.keys, ['melee']);
    assert.ok(!groups.find(g => g.key === 'type')?.keys.includes('smash'));

    // Pickers & Inspector dropdowns reflect live tag changes
    const offeredTags = TagOptions().map(([value]) => value);
    assert.ok(!offeredTags.includes('tag:school:illusion'));
    assert.ok(offeredTags.includes('tag:school:blood'));

    const offeredEffects = EffectOptions().map(([value]) => value);
    assert.ok(!offeredEffects.includes('effect:poiseDamage'));

    const triggerTags = TagChoices().map(choice => choice.value);
    assert.ok(!triggerTags.includes('school:illusion'));
    assert.ok(triggerTags.includes('school:blood'));

    const statusChoices = StatusChoices().map(choice => choice.value);
    assert.ok(!statusChoices.includes('crimsonBlight'));

    const inspectorSchools = FieldChoices('school', null).map(choice => choice.value);
    assert.deepEqual(inspectorSchools, ['martial']);
    const inspectorTypes = FieldChoices('type', null).map(choice => choice.value);
    assert.ok(!inspectorTypes.includes('smash'));

    // Pool planner & Batch Generator respect active constraints and custom schools
    const planned = PlanCardPoolInputs(
        {
            total: 12,
            seed: 'tags-sync',
            allowedEffects: effects,
            allowedStatuses: statuses,
            allowedKeywords: keywords,
            keywordOdds: 50,
            areaOdds: 80,
        },
        {
            allowedSchools: schoolIds,
            allowedCamps: camps,
            allowedTypes: types,
            allowedRanges: ranges,
            allowedKeywords: keywords,
            allowArea: false,
        },
    );
    for (const input of planned.inputs)
    {
        assert.equal(input.camp, 'martial');
        assert.notEqual(input.type, 'smash');
        assert.notEqual(input.range, 'reach');
        assert.notEqual(input.keyword, 'ethereal');
        assert.equal(input.area, false);
    }

    const batch = GenerateCardBatch(
        {
            count: 6,
            seed: 'custom-school-batch',
            camp: 'spell',
            school: 'blood',
            targeting: 'auto',
        },
        {
            allowedSchools: ['blood'],
            allowedTargeting: ['single'],
            allowedEffects: effects,
            allowedStatuses: statuses,
        },
    );
    assert.equal(batch.cards.length, 6);
    for (const card of batch.cards)
    {
        assert.ok(card.tags.includes('school:blood'));
        assert.ok(!card.tags.includes('targeting:area'));
        assert.ok(!(card.effects || []).some(e => e.op === 'poiseDamage'));
    }
});
