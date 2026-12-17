// Which parts of the Attributes tab a change redraws, run from JSON cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-refresh-model.json' with { type: 'json' };
import { ScopesToRun } from '../tools/score-studio/studio/attributeRefreshModel.js';

for (const refreshCase of fixture.cases)
{
    test(refreshCase.name, () =>
    {
        assert.deepEqual(ScopesToRun(refreshCase.requested), refreshCase.expected);
    });
}
