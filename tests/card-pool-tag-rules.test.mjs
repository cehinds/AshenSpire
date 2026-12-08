import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    ActiveGameStances,
    AvailableClassPresets,
    ClassPresetRules,
    DefaultTagTypeRules,
    InferTagRulesFromCards,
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
    SetTagsTypeWeights,
    SortStanceColumn,
    UpdateStanceColumn,
    UpsertTagRule,
} from '../tools/score-studio/studio/tagStanceBoardModel.js';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/card-pool-tag-rules.json', import.meta.url),
));
const { tags: T, stances: S } = fixture;

test('ActiveGameStances dynamically reflects enabled, disabled, and custom game stances', () =>
{
    const stances = ActiveGameStances(fixture.customProfile);
    assert.deepEqual(
        stances.map(entry => entry.id),
        fixture.expectedCustomStanceIds,
    );
    assert.equal(stances[0].name, 'Strike');
    assert.equal(stances[2].name, 'Parry');
});

test('leading tag sets default card type and explicit overwrites win over leading tags', () =>
{
    const rules = DefaultTagTypeRules();
    const stances = ActiveGameStances();

    const fireResolved = ResolveTagRuleForTags([T.spell, T.arcane, T.fire], rules, stances);
    assert.equal(fireResolved.rule.tag, T.fire);
    assert.equal(fireResolved.stance, S.attack);
    assert.equal(fireResolved.cardType, S.attack);
    assert.equal(fireResolved.reason, 'leadingTag');
    assert.ok(fireResolved.conflicts.includes(T.spell));

    const divineResolved = ResolveTagRuleForTags([T.spell, T.divine, T.sacred], rules, stances);
    assert.equal(divineResolved.rule.tag, T.divine);
    assert.equal(divineResolved.cardType, S.skill);

    const overwritten = SetTagsOverrideType(rules, [T.fire], S.sweep);
    const sweepResolved = ResolveTagRuleForTags([T.spell, T.fire], overwritten, stances);
    assert.equal(sweepResolved.cardType, S.sweep);
    assert.equal(sweepResolved.reason, 'overrideType');
});

test('PlanCardPool applies Tag -> Stance defaults, custom tag counts, and custom game stances', () =>
{
    const baseRules = DefaultTagTypeRules();
    const rulesWithHeavy = SetTagPoolCount(baseRules, [T.heavy], 4);
    const rulesWithFireSweep = SetTagsOverrideType(rulesWithHeavy, [T.fire], S.sweep);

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
    assert.ok(fireInputs.every(input => input.type === S.sweep));

    const divineInputs = plan.inputs.filter(
        input => input.school === 'divine' && !(input.extraTags || []).includes(T.heavy),
    );
    assert.ok(divineInputs.every(input => input.type === S.skill));

    const heavyCards = plan.cards.filter(card => card.tags.includes(T.heavy));
    assert.equal(heavyCards.length, 4);

    const customPlan = PlanCardPool(
        {
            perSchool: { earth: 2 },
            rarity: { common: 100 },
            rank: { 1: 100 },
            useTagTypeDefaults: true,
            tagTypeDefaults: fixture.wardenRules,
            seed: 'custom-stance-1',
        },
        { gameProfile: fixture.wardenProfile },
    );
    assert.ok(customPlan.cards.every(card => card.tags.includes(S.warden)));
    assert.equal(customPlan.tagMatches[T.earth], 2);

    const offPlan = PlanCardPoolInputs({
        perSchool: { divine: 4 },
        type: { [S.attack]: 100 },
        rarity: { common: 100 },
        rank: { 1: 100 },
        useTagTypeDefaults: false,
        tagTypeDefaults: baseRules,
        seed: 'off-1',
    });
    assert.ok(offPlan.inputs.every(input => input.type === S.attack));
});

test('tagStanceBoardModel supports drag/drop move, reorder, right-click edits, column ops, and JSON round-trip', () =>
{
    const stances = ActiveGameStances();
    const activeIds = new Set(stances.map(entry => entry.id));
    let rules = DefaultTagTypeRules();

    rules = MoveTagsToStance(rules, [T.fire], S.defend, T.earth);
    const defendTags = RulesForStance(rules, S.defend, activeIds).map(rule => rule.tag);
    assert.ok(defendTags.indexOf(T.fire) < defendTags.indexOf(T.earth));

    rules = MoveTagsToTop(rules, [T.blood, T.oath]);
    assert.equal(rules[0].tag, T.blood);
    assert.equal(rules[1].tag, T.oath);

    rules = SetTagsLeading(rules, [T.blood], true);
    assert.equal(rules[0].leading, true);

    rules = UpsertTagRule(rules, T.custom, S.smash);
    assert.equal(FilterRules(rules, { query: 'testtag' }).length, 1);

    rules = SortStanceColumn(rules, S.smash, activeIds);
    const smashSorted = RulesForStance(rules, S.smash, activeIds).map(rule => rule.tag);
    assert.deepEqual(smashSorted, [...smashSorted].sort((a, b) => a.localeCompare(b)));

    rules = SetTagsOverrideType(rules, [T.custom], S.counter);
    assert.equal(rules.find(rule => rule.tag === T.custom).overrideType, S.counter);

    rules = UpdateStanceColumn(rules, S.smash, activeIds, rule => ({ ...rule, overrideType: '' }));
    assert.equal(rules.find(rule => rule.tag === T.custom).overrideType, '');

    rules = ResetTagsToDefault(rules, [T.fire]);
    assert.equal(rules.find(rule => rule.tag === T.fire).stance, S.attack);

    rules = RemoveTagRules(rules, [T.custom]);
    assert.ok(!rules.some(rule => rule.tag === T.custom));

    rules = MoveTagsToStance(rules, [T.blood], UNASSIGNED_COLUMN_ID);
    assert.ok(RulesForStance(rules, UNASSIGNED_COLUMN_ID, activeIds).some(rule => rule.tag === T.blood));

    const rawJson = SerializeTagRulesJson(rules);
    assert.deepEqual(ParseTagRulesJson(rawJson), rules);
    const savedConfigJson = BuildSavedConfigJson(rules);
    assert.deepEqual(ParseTagRulesJson(savedConfigJson), rules);
});

test('per-tag % splits, conflict precedence summary, class presets, and infer-from-cards work end-to-end', () =>
{
    const base = DefaultTagTypeRules();
    const weighted = SetTagsTypeWeights(base, [T.fire], fixture.splitWeights);
    const splitPlan = PlanCardPoolInputs({
        perSchool: { fire: 10 },
        rarity: { common: 100 },
        rank: { 1: 100 },
        useTagTypeDefaults: true,
        tagTypeDefaults: weighted,
        seed: 'split-1',
    });
    assert.equal(splitPlan.inputs.filter(input => input.type === S.attack).length, 6);
    assert.equal(splitPlan.inputs.filter(input => input.type === S.sweep).length, 4);

    assert.ok(splitPlan.conflictSummary.length >= 1);
    const fireConflict = splitPlan.conflictSummary.find(entry => entry.winnerTag === T.fire);
    assert.equal(fireConflict.count, 10);
    assert.ok(fireConflict.overriddenTags.includes(T.spell));

    const presets = AvailableClassPresets();
    assert.ok(
        presets.includes(fixture.presets.reaver)
        && presets.includes(fixture.presets.starseer)
        && presets.includes(fixture.presets.herald),
    );
    const heraldRules = ClassPresetRules(fixture.presets.herald);
    const heraldDivine = heraldRules.find(rule => rule.tag === T.divine);
    assert.equal(heraldDivine.types[S.skill], 65);
    assert.equal(heraldDivine.types[S.defend], 25);

    const { rules: inferred, updatedCount } = InferTagRulesFromCards(
        fixture.inferSampleCards,
        base,
        ActiveGameStances(),
    );
    assert.equal(inferred.find(rule => rule.tag === T.fire).stance, S.smash);
    assert.equal(inferred.find(rule => rule.tag === T.divine).stance, S.defend);
    assert.ok(updatedCount >= 2);
});
