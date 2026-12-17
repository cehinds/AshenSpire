// tests/split-owners.test.mjs — splitOwners.keep holds a moved reader's committed owner.
import assert from 'node:assert/strict';
import test from 'node:test';

import { SplitOwner } from '../tools/lib/splitOwners.mjs';
import fixture from './fixtures/split-owner-cases.json' with { type: 'json' };

for (const entry of fixture.cases)
{
    test(entry.name, () =>
    {
        const settings = {
            keep: entry.keep,
            splitFrom: fixture.splitFrom,
        };
        const owner = SplitOwner(
            entry.found,
            entry.committed ?? undefined,
            settings,
        );
        assert.deepEqual(owner, entry.expected);
    });
}
