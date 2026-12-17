import test from 'node:test';
import assert from 'node:assert/strict';
import { InSourceOrder } from '../tools/score-studio/contentEditor/formKit/searchSelectModel.js';
import fixture from './fixtures/multi-select.json' with { type: 'json' };

test(fixture.title, () =>
{
    for (const { chosen, stored } of fixture.cases)
    {
        assert.deepEqual(InSourceOrder(chosen, fixture.ids), stored, JSON.stringify(chosen));
    }
});
