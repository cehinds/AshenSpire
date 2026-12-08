import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ActiveGameStances,
    DefaultTagTypeRules,
    ResolveTagRuleForTags,
    UNASSIGNED_COLUMN_ID,
} from '../src/model/cardPoolTagRules.js';
import { PlanCardPool, PlanCardPoolInputs } from '../src/model/cardPoolPlan.js';
import {
    BuildSavedConfigJson,
    FilterRules,
    MoveTagsToStance,
    MoveTagsToTop,
    ParseTagRulesJson,
    RemoveTagRules,
    ResetTagsToDefault,
    RulesForStance,
    SerializeTagRulesJson,
    SetTagPoolCount,
    SetTagsLeading,
    SetTagsOverrideType,
    SortStanceColumn,
    UpdateStanceColumn,
    UpsertTagRule,
} from '../tools/score-studio/studio/tagStanceBoardModel.js';

test('ActiveGameStances dynamically reflects enabled, disabled, and custom game stances', () =>
{
    const customProfile = {
        modules: {
            stances: {
                ruleset: 'triangle',
                triangle: {
                    stances: [
                        { id: 'attack', kind: 'stance', enabled: true, name: 'Strike' },
                        { id: 'smash', kind: 'stance', enabled: false, name: 'Smash' },
                        { id: 'defend', kind: 'stance', enabled: true, name: 'Guard' },
                        { id: 'parry', kind: 'stance', enabled: true, name: 'Parry' },
                        { id: 'counter', kind: 'tag', enabled: true, name: 'Counter', maneuver: 'counter' },
                    ],
                },
            },
        },
    };
    const stances = ActiveGameStances(customProfile);
    assert.deepEqual(
        stances.map(entry => entry.id),
        ['attack', 'defend', 'parry'],
    );
    assert.equal(stances[0].name, 'Strike');
    assert.equal(stances[2].name, 'Parry');
});

test('leading tag sets default card type and explicit overwrites win over leading tags', () =>
{
    const rules = DefaultTagTypeRules();
    const stances = ActiveGameStances();

    // school:fire is marked leading -> attack beats camp:spell (skill) and tradition:arcane (skill)
    const fireResolved = ResolveTagRuleForTags(
        ['camp:spell', 'tradition:arcane', 'school:fire'],
        rules,
        stances,
    );
    assert.equal(fireResolved.rule.tag, 'school:fire');
    assert.equal(fireResolved.stance, 'attack');
    assert.equal(fireResolved.cardType, 'attack');
    assert.equal(fireResolved.reason, 'leadingTag');
    assert.ok(fireResolved.conflicts.includes('camp:spell'));

    // school:divine is marked leading -> skill
    const divineResolved = ResolveTagRuleForTags(
        ['camp:spell', 'school:divine', 'damage:sacred'],
        rules,
        stances,
    );
    assert.equal(divineResolved.rule.tag, 'school:divine');
    assert.equal(divineResolved.cardType, 'skill');

    // Explicit overwrite beats leading tag default
    const overwritten = SetTagsOverrideType(rules, ['school:fire'], 'sweep');
    const sweepResolved = ResolveTagRuleForTags(
        ['camp:spell', 'school:fire'],
        overwritten,
        stances,
    );
    assert.equal(sweepResolved.cardType, 'sweep');
    assert.equal(sweepResolved.reason, 'overrideType');
});

test('PlanCardPool applies Tag -> Stance defaults, custom tag counts, and custom game stances', () =>
{
    const baseRules = DefaultTagTypeRules();
    const rulesWithHeavy = SetTagPoolCount(baseRules, ['technique:heavy'], 4);
    const rulesWithFireSweep = SetTagsOverrideType(rulesWithHeavy, ['school:fire'], 'sweep');

    const plan = PlanCardPool({
        perSchool: { fire: 3, divine: 3, earth: 2, none: 4 },
        rarity: { common: 100 },
        rank: { 1: 100 },
        useTagTypeDefaults: true,
        tagTypeDefaults: rulesWithFireSweep,
        seed: 'tag-defaults-1',
    });

    assert.equal(plan.count, 12);
    const fireInputs = plan.inputs.filter(input => input.school === 'fire');
    assert.equal(fireInputs.length, 3);
    assert.ok(fireInputs.every(input => input.type === 'sweep'));

    const divineInputs = plan.inputs.filter(
        input => input.school === 'divine' && !(input.extraTags || []).includes('technique:heavy'),
    );
    assert.ok(divineInputs.every(input => input.type === 'skill'));

    const heavyCards = plan.cards.filter(card => card.tags.includes('technique:heavy'));
    assert.equal(heavyCards.length, 4);

    // Custom dynamic stance attaches maneuver:<customStance>
    const customProfile = {
        modules: {
            stances: {
                ruleset: 'triangle',
                triangle: {
                    stances: [
                        { id: 'attack', kind: 'stance', enabled: true, name: 'Attack' },
                        { id: 'warden', kind: 'stance', enabled: true, name: 'Warden' },
                    ],
                },
            },
        },
    };
    const customRules = [
        { tag: 'school:earth', stance: 'warden', leading: true },
    ];
    const customPlan = PlanCardPool(
        {
            perSchool: { earth: 2 },
            rarity: { common: 100 },
            rank: { 1: 100 },
            useTagTypeDefaults: true,
            tagTypeDefaults: customRules,
            seed: 'custom-stance-1',
        },
        { gameProfile: customProfile },
    );
    assert.ok(customPlan.cards.every(card => card.tags.includes('maneuver:warden')));
    assert.equal(customPlan.tagMatches['school:earth'], 2);

    // Turning off useTagTypeDefaults falls back to global type shares
    const offPlan = PlanCardPoolInputs({
        perSchool: { divine: 4 },
        type: { attack: 100 },
        rarity: { common: 100 },
        rank: { 1: 100 },
        useTagTypeDefaults: false,
        tagTypeDefaults: baseRules,
        seed: 'off-1',
    });
    assert.ok(offPlan.inputs.every(input => input.type === 'attack'));
});

test('tagStanceBoardModel supports drag/drop move, reorder, right-click edits, column ops, and JSON round-trip', () =>
{
    const stances = ActiveGameStances();
    const activeIds = new Set(stances.map(entry => entry.id));
    let rules = DefaultTagTypeRules();

    // Drag school:fire to defend before school:earth
    rules = MoveTagsToStance(rules, ['school:fire'], 'defend', 'school:earth');
    const defendTags = RulesForStance(rules, 'defend', activeIds).map(rule => rule.tag);
    assert.ok(defendTags.indexOf('school:fire') < defendTags.indexOf('school:earth'));

    // Multi-select move to top & toggle leading
    rules = MoveTagsToTop(rules, ['theme:blood', 'theme:oath']);
    assert.equal(rules[0].tag, 'theme:blood');
    assert.equal(rules[1].tag, 'theme:oath');

    rules = SetTagsLeading(rules, ['theme:blood'], true);
    assert.equal(rules[0].leading, true);

    // Add custom tag, filter, sort column, clear overrides, reset single tag, remove tag
    rules = UpsertTagRule(rules, 'custom:testTag', 'smash');
    assert.ok(FilterRules(rules, { query: 'testtag' }).length === 1);

    rules = SortStanceColumn(rules, 'smash', activeIds);
    const smashSorted = RulesForStance(rules, 'smash', activeIds).map(rule => rule.tag);
    assert.deepEqual(smashSorted, [...smashSorted].sort((a, b) => a.localeCompare(b)));

    rules = SetTagsOverrideType(rules, ['custom:testTag'], 'counter');
    assert.equal(rules.find(rule => rule.tag === 'custom:testTag').overrideType, 'counter');

    rules = UpdateStanceColumn(rules, 'smash', activeIds, rule => ({ ...rule, overrideType: '' }));
    assert.equal(rules.find(rule => rule.tag === 'custom:testTag').overrideType, '');

    rules = ResetTagsToDefault(rules, ['school:fire']);
    assert.equal(rules.find(rule => rule.tag === 'school:fire').stance, 'attack');

    rules = RemoveTagRules(rules, ['custom:testTag']);
    assert.ok(!rules.some(rule => rule.tag === 'custom:testTag'));

    // Unassigned column captures unassigned tags
    rules = MoveTagsToStance(rules, ['theme:blood'], UNASSIGNED_COLUMN_ID);
    assert.ok(RulesForStance(rules, UNASSIGNED_COLUMN_ID, activeIds).some(rule => rule.tag === 'theme:blood'));

    // JSON round-trip (array and full saved config object)
    const rawJson = SerializeTagRulesJson(rules);
    assert.deepEqual(ParseTagRulesJson(rawJson), rules);
    const savedConfigJson = BuildSavedConfigJson(rules);
    assert.deepEqual(ParseTagRulesJson(savedConfigJson), rules);
});
