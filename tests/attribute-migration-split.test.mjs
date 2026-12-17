// A migration mapping may name several targets: a record copies its value to each, an id list
// maps to every target once, and a single-id field takes the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-migration-split.json' with { type: 'json' };
import {
    NormalizeMigrationPlan,
    PlanAttributeMigration,
} from '../src/model/attributeMigration.js';
import { GetRepoPath } from '../src/model/pathRegistry.js';

const derivedPath = GetRepoPath(fixture.pathKeys.derived);
const fixPath = GetRepoPath(fixture.pathKeys.fix);

function plannedFile(path)
{
    const files = {
        [derivedPath]: JSON.stringify(fixture.files.derived),
        [fixPath]: JSON.stringify(fixture.files.fix),
    };
    const result = PlanAttributeMigration(files, structuredClone(fixture.plan));
    return JSON.parse(result.nextFiles[path]);
}

test(fixture.names.record, () =>
{
    const derived = plannedFile(derivedPath);
    assert.deepEqual(derived.rules.energy, fixture.expected.record);
});

test(fixture.names.idList, () =>
{
    const fix = plannedFile(fixPath);
    assert.deepEqual(fix.ratings.prAttributes, fixture.expected.idList);
});

test(fixture.names.singleId, () =>
{
    const fix = plannedFile(fixPath);
    assert.equal(fix.elements.fire.burnAttribute, fixture.expected.singleId);
});

test(fixture.names.normalize, () =>
{
    const draft = structuredClone(fixture.plan);
    draft.mappings[0].label = fixture.expected.firstLabel;
    const attributes = NormalizeMigrationPlan(draft, []);
    assert.deepEqual(
        attributes.map(attribute => attribute.id),
        fixture.expected.idList,
    );
    assert.equal(attributes[0].label, fixture.expected.firstLabel);
    assert.notEqual(attributes[1].label, fixture.expected.firstLabel);
});
