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
const {
    tags: T,
    stances: S,
    reasons: R,
    poolPlans: P,
} = fixture;

const defaultStances = ActiveGameStances();
const guardStanceId = defaultStances.find(entry => entry.beats.includes(S.attack)).id;

test('ActiveGameStances dynamically reflects enabled, disabled, and custom game stances', () =>
{
    const stances = ActiveGameStances(fixture.customProfile);
    assert.deepEqual(
        stances.map(entry => entry.id),
        fixture.expectedCustomStances.ids,
    );
    assert.equal(stances[0].name, fixture.expectedCustomStances.firstName);
    assert.equal(stances[2].name, fixture.expectedCustomStances.thirdName);
});

test('leading tag sets default card type and explicit overwrites win over leading tags', () =>
{
    const rules = DefaultTagTypeRules();

    const fireResolved = ResolveTagRuleForTags(fixture.resolutionCases.fireTags, rules, defaultStances);
    assert.equal(fireResolved.rule.tag, T.fire);
    assert.equal(fireResolved.stance, S.attack);
    assert.equal(fireResolved.cardType, S.attack);
    assert.equal(fireResolved.reason, R.leadingTag);
    assert.ok(fireResolved.conflicts.includes(T.spell));

    const divineResolved = ResolveTagRuleForTags(fixture.resolutionCases.divineTags, rules, defaultStances);
    assert.equal(divineResolved.rule.tag, T.divine);
    assert.equal(divineResolved.cardType, S.skill);

    const overwritten = SetTagsOverrideType(rules, [T.fire], S.sweep);
    const sweepResolved = ResolveTagRuleForTags(fixture.resolutionCases.fireOverrideTags, overwritten, defaultStances);
    assert.equal(sweepResolved.cardType, S.sweep);
    assert.equal(sweepResolved.reason, R.overrideType);
});

test('PlanCardPool applies Tag -> Stance defaults, custom tag counts, and custom game stances', () =>
{
    const baseRules = DefaultTagTypeRules();
    const rulesWithHeavy = SetTagPoolCount(baseRules, [T.heavy], P.heavyCount);
    const rulesWithFireSweep = SetTagsOverrideType(rulesWithHeavy, [T.fire], S.sweep);

    const plan = PlanCardPool({
        ...P.tagDefaults,
        tagTypeDefaults: rulesWithFireSweep,
    });

    assert.equal(plan.count, P.expectedTotal);
    const fireInputs = plan.inputs.filter(input => input.school === P.fireSchool);
    assert.equal(fireInputs.length, P.expectedFireCount);
    assert.ok(fireInputs.every(input => input.type === S.sweep));

    const divineInputs = plan.inputs.filter(
        input => input.school === P.divineSchool && !(input.extraTags || []).includes(T.heavy),
    );
    assert.ok(divineInputs.every(input => input.type === S.skill));

    const heavyCards = plan.cards.filter(card => card.tags.includes(T.heavy));
    assert.equal(heavyCards.length, P.heavyCount);

    const customPlan = PlanCardPool(
        {
            ...P.customStance,
            tagTypeDefaults: fixture.wardenRules,
        },
        { gameProfile: fixture.wardenProfile },
    );
    assert.ok(customPlan.cards.every(card => card.tags.includes(S.warden)));
    assert.equal(customPlan.tagMatches[T.earth], P.expectedEarthMatches);

    const offPlan = PlanCardPoolInputs({
        ...P.disabledDefaults,
        tagTypeDefaults: baseRules,
    });
    assert.ok(offPlan.inputs.every(input => input.type === S.attack));
});

test('tagStanceBoardModel supports drag/drop move, reorder, right-click edits, column ops, and JSON round-trip', () =>
{
    const activeIds = new Set(defaultStances.map(entry => entry.id));
    let rules = DefaultTagTypeRules();

    rules = MoveTagsToStance(rules, [T.fire], guardStanceId, T.earth);
    const guardTags = RulesForStance(rules, guardStanceId, activeIds).map(rule => rule.tag);
    assert.ok(guardTags.indexOf(T.fire) < guardTags.indexOf(T.earth));

    rules = MoveTagsToTop(rules, [T.blood, T.oath]);
    assert.equal(rules[0].tag, T.blood);
    assert.equal(rules[1].tag, T.oath);

    rules = SetTagsLeading(rules, [T.blood], true);
    assert.equal(rules[0].leading, true);

    rules = UpsertTagRule(rules, T.custom, S.smash);
    assert.equal(
        FilterRules(rules, { query: fixture.boardQueries.customFilter }).length,
        fixture.boardQueries.expectedFilterCount,
    );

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
        ...P.splitPlan,
        tagTypeDefaults: weighted,
    });
    assert.equal(
        splitPlan.inputs.filter(input => input.type === S.attack).length,
        P.expectedSplitCounts.attack,
    );
    assert.equal(
        splitPlan.inputs.filter(input => input.type === S.sweep).length,
        P.expectedSplitCounts.sweep,
    );

    assert.ok(splitPlan.conflictSummary.length >= 1);
    const fireConflict = splitPlan.conflictSummary.find(entry => entry.winnerTag === T.fire);
    assert.equal(fireConflict.count, P.expectedSplitCounts.conflictCount);
    assert.ok(fireConflict.overriddenTags.includes(T.spell));

    const presets = AvailableClassPresets();
    for (const id of fixture.presets.required)
    {
        assert.ok(presets.includes(id));
    }
    const heraldRules = ClassPresetRules(fixture.presets.heraldId);
    const heraldDivine = heraldRules.find(rule => rule.tag === T.divine);
    assert.equal(heraldDivine.types[S.skill], fixture.presets.expectedHeraldDivineSkill);
    assert.equal(heraldDivine.types[guardStanceId], fixture.presets.expectedHeraldDivineGuard);

    const roleStance = role => (role === 'guard' ? guardStanceId : S[role]);
    const inferCards = fixture.inferSampleSpecs.map(spec => ({
        type: spec.type,
        tags: [`${S.maneuverPrefix}${roleStance(spec.stanceRole)}`, spec.tag],
    }));
    const { rules: inferred, updatedCount } = InferTagRulesFromCards(inferCards, base, defaultStances);
    assert.equal(inferred.find(rule => rule.tag === T.fire).stance, S.smash);
    assert.equal(inferred.find(rule => rule.tag === T.divine).stance, guardStanceId);
    assert.ok(updatedCount >= fixture.expectedMinInferredUpdates);
});
