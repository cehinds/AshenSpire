import test from 'node:test';
import assert from 'node:assert/strict';
import { GoverningRules, PanelFields, SharedValue } from '../src/model/partPanel.js';
import fixture from './fixtures/part-panel.json' with { type: 'json' };

const [onceTitle, mixedTitle, alsoTitle, emptyTitle] = fixture.titles;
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
