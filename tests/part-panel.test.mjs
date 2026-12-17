import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BoxFields,
    GoverningRules,
    PanelFields,
    SetVisibility,
    SharedValue,
    VisibilityRows,
} from '../src/model/partPanel.js';
import panelConfig from '../tools/score-studio/studio/partPanel.json' with { type: 'json' };
import selection from '../tools/score-studio/studio/faceSelection.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/part-panel.json' with { type: 'json' };

const [onceTitle, mixedTitle, alsoTitle, emptyTitle, rowsTitle, setTitle, markTitle, ownTitle, boxTitle] =
    fixture.titles;
const { plan, expected } = fixture;
const indexOf = (entry) => fixture.indexByPart[entry.partId] ?? -1;

function fieldsFor(rules, indexes)
{
    return PanelFields({ ...plan, rules, indexes });
}

test(onceTitle, () =>
{
    const found = GoverningRules(fixture.entries, indexOf);

    assert.deepEqual(found.rules, fixture.expectedRules);
    assert.deepEqual(found.perPart, fixture.expectedPerPart);
    assert.deepEqual(GoverningRules(fixture.ungovernedEntries, indexOf).ungoverned, fixture.ungovernedIds);
});

test(mixedTitle, () =>
{
    const size = fieldsFor(fixture.rules, fixture.expectedRules).find((field) => field.mixed);

    assert.equal(size.placeholder, expected.mixedText);
    assert.equal(SharedValue(fixture.rules.map((rule) => rule.sizeScale)).mixed, true);
    assert.equal(SharedValue(fixture.sameRules.map((rule) => rule.sizeScale)).mixed, false);
});

test(alsoTitle, () =>
{
    const fields = fieldsFor(fixture.rules, fixture.expectedRules);
    const size = fields.find((field) => field.label === plan.ruleFields[0].label);
    const sits = fields.find((field) => field.label === plan.ruleFields[1].label);

    assert.equal(size.path, expected.sizePath);
    assert.deepEqual(size.alsoWrites, expected.sizeAlso);
    assert.equal(sits.mixed, expected.sitsMixed);
});

test(emptyTitle, () =>
{
    assert.deepEqual(fieldsFor(fixture.rules, []), []);
    const headings = fieldsFor(fixture.rules, fixture.expectedRules)
        .filter((field) => field.type === plan.words.headingType)
        .map((field) => field.path);

    assert.deepEqual(headings, expected.headings);
});

test(rowsTitle, () =>
{
    const { views, ids, words, expectedStates } = fixture.visibility;
    const rows = VisibilityRows(views, ids, words);

    assert.deepEqual(rows.map((row) => row.state), expectedStates);
});

test(setTitle, () =>
{
    const { views, ids, words, setState, expectedAfter, expectedCleared } = fixture.visibility;
    const [firstView] = views;
    const shown = SetVisibility(views, firstView.id, ids, setState, words.inherit);
    const cleared = SetVisibility(shown, firstView.id, ids, words.inherit, words.inherit);

    assert.deepEqual(shown[0].parts, expectedAfter);
    assert.deepEqual(cleared[0].parts, expectedCleared);
    assert.deepEqual(views[0].parts, fixture.visibility.views[0].parts);
});

test(markTitle, () =>
{
    const marks = selection.parts.filter((part) => part.kind === fixture.markKind);
    const textIds = new Set(selection.parts.filter((part) => part.kind !== fixture.markKind)
        .map((part) => part.id));

    for (const [partId, mark] of Object.entries(panelConfig.marks))
    {
        const part = marks.find((candidate) => candidate.id === partId);
        assert.ok(part, partId);
        assert.equal(part.section, mark.section);
        assert.equal(textIds.has(partId), false);
    }
});

test(ownTitle, () =>
{
    const path = fileURLToPath(new URL(fixture.panelSource, import.meta.url));
    const source = readFileSync(path, fixture.encoding);

    assert.equal(panelConfig.section, fixture.panelSection);
    assert.ok(source.includes(fixture.guardText));
    assert.notEqual(panelConfig.section, fixture.cardCategoriesSection);
});

test(boxTitle, () =>
{
    const fields = BoxFields(fixture.boxFields, fixture.boxGroups, fixture.boxWords, fixture.boxJoin);

    assert.deepEqual(fields.map((field) => field.path), fixture.boxExpected);
});
