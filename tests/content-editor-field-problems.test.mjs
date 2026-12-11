// Stored field problems of one entry: replaced on a redraw, cleared by a fix, dropped on leaving.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-field-problems.json' with { type: 'json' };
import { FieldProblems } from '../tools/score-studio/contentEditor/formKit/fieldProblems.js';

function reportAll(scope)
{
    fixture.paths.forEach((path) => scope.ReportStored(path, fixture.message));
}

test(fixture.titles.replace, () =>
{
    const problems = new FieldProblems();
    const scope = problems.Scope(fixture.scopeKeys[0]);
    for (let draw = 0; draw < fixture.repeats; draw += 1)
    {
        scope.ResetFields();
        reportAll(scope);
    }
    assert.equal(problems.Count(), fixture.paths.length);
});

test(fixture.titles.fix, () =>
{
    const problems = new FieldProblems();
    const scope = problems.Scope(fixture.scopeKeys[0]);
    reportAll(scope);
    scope.ReportStored(fixture.paths[0], null);
    assert.equal(problems.Count(), fixture.paths.length - 1);
});

test(fixture.titles.leave, () =>
{
    const problems = new FieldProblems();
    fixture.scopeKeys.forEach((key) => reportAll(problems.Scope(key)));
    problems.Scope(fixture.scopeKeys[0]).ResetFields();
    assert.equal(problems.Count(), fixture.paths.length);
});
