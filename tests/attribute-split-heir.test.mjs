// A split migration moves a save's retired seats to its first target, so no points appear.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-split-heir.json' with { type: 'json' };
import { MigrationHeir } from '../src/model/attributeMigrationTargets.js';
import { MigrateRetiredAllocation } from '../src/model/attributes.js';

const { names } = fixture;

test(names.heirIsFirstTarget, () =>
{
    assert.equal(MigrationHeir(fixture.split), fixture.split.to[0]);
});

test(names.singleHeir, () =>
{
    assert.equal(MigrationHeir(fixture.single), fixture.single.to);
});

test(names.allocationMovesToHeir, () =>
{
    const source = {
        attributeRules: {
            migrations: [
                fixture.split,
            ],
        },
    };
    assert.deepEqual(MigrateRetiredAllocation(fixture.allocation, source), fixture.expected);
});
