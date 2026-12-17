// Moving one entry within an ordered list.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/list-order.json' with { type: 'json' };
import { MoveItem } from '../tools/score-studio/studio/kit/listOrder.js';

for (const moveCase of fixture.cases)
{
    test(moveCase.name, () =>
    {
        const before = structuredClone(moveCase.list);
        const moved = MoveItem(moveCase.list, moveCase.from, moveCase.to);
        assert.deepEqual(moveCase.list, before);
        if (moveCase.unchanged)
        {
            assert.equal(moved, moveCase.list);
            return;
        }
        assert.deepEqual(moved, moveCase.expected);
    });
}
