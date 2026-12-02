import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PinnedStack, MoveInStack, DesignTransform, RemoveFromStack } from '../src/ui/cardDesignGeometry.js';
const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/design-layer-stack.json', import.meta.url)));
test('locked layers keep absolute top-first positions during moves and additions', () =>
{
    for (const entry of fixture.moves)
    {
        assert.deepEqual(MoveInStack(fixture.stack, entry.chosen, entry.target, fixture.locks),
            entry.expected);
    }
    assert.deepEqual(PinnedStack(fixture.added, fixture.locks), fixture.addedExpected);
    assert.deepEqual(PinnedStack(fixture.stack, { front: 0, middle: 1 }), fixture.stack);
});
test('transform values survive persistence and reject nonfinite values', () =>
{
    const values = { x: 12, y: -5, scale: 1.5, rotation: 30 };
    assert.deepEqual(DesignTransform(JSON.parse(JSON.stringify(values))), values);
    assert.deepEqual(DesignTransform({ x: Infinity, rotation: NaN }), {});
});

test('removal preserves middle locks and refuses an impossible absolute slot', () =>
{
    assert.deepEqual(RemoveFromStack(fixture.added, ['new'], fixture.locks),
        ['front', 'middle', 'back', 'base']);
    assert.equal(RemoveFromStack(fixture.stack, ['front'], { base: 3 }), null);
    assert.deepEqual(RemoveFromStack(fixture.stack, ['middle'], fixture.locks), fixture.stack);
});
