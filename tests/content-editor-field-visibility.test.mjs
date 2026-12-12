// Per-project Game rules field visibility. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-field-visibility.json' with { type: 'json' };
import { FieldVisibility } from '../tools/score-studio/contentEditor/fieldVisibility.js';
import { FieldProblems } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';

function layoutOver(saved)
{
    return {
        GetHiddenFields: () => saved.hiddenFields ?? {},
        SetHiddenFields: (next) =>
        {
            saved.hiddenFields = JSON.parse(JSON.stringify(next));
        },
    };
}

test(fixture.titles.roundTrip, () =>
{
    const saved = {};
    new FieldVisibility(layoutOver(saved)).Save(fixture.sectionId, fixture.hidden);
    const reopened = new FieldVisibility(layoutOver(JSON.parse(JSON.stringify(saved))));
    assert.deepEqual([...reopened.Hidden(fixture.sectionId)], fixture.hidden);
    assert.equal(reopened.Hidden(fixture.otherSectionId).size, 0);
});

test(fixture.titles.default, () =>
{
    assert.equal(new FieldVisibility(layoutOver({})).Hidden(fixture.sectionId).size, 0);
    assert.equal(new FieldVisibility(null).Hidden(fixture.sectionId).size, 0);
});

test(fixture.titles.restore, () =>
{
    const saved = {};
    const visibility = new FieldVisibility(layoutOver(saved));
    visibility.Save(fixture.sectionId, fixture.hidden);
    visibility.Save(fixture.sectionId, []);
    assert.deepEqual(saved.hiddenFields, {});
});

test(fixture.titles.problems, () =>
{
    const problems = new FieldProblems();
    const scope = problems.Scope(fixture.scopeKey);
    fixture.problemPaths.forEach((path) => scope.ReportStored(path, fixture.problemMessage));
    assert.equal(problems.Count(), fixture.problemPaths.length);
    scope.SetHidden(fixture.hidden);
    assert.equal(problems.Count(), 1);
    scope.SetHidden([]);
    assert.equal(problems.Count(), fixture.problemPaths.length);
});
