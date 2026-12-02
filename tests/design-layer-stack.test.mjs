import { RemoveLayers, PinLayer, SaveTransform } from '../tools/score-studio/studio/designLayerState.js';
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

test('every configured anchor remains absolute during multi-selection moves and insertions', () =>
{
    for (const locks of fixture.anchorCases)
    {
        for (const target of fixture.stack)
        {
            const moved = MoveInStack(fixture.stack, fixture.stack.slice(0, 3), target, locks);
            const added = PinnedStack(fixture.added, locks);
            for (const [id, index] of Object.entries(locks))
            {
                assert.equal(moved[index], id);
                assert.equal(added[index], id);
            }
        }
        for (const id of fixture.stack)
        {
            const removed = RemoveFromStack(fixture.stack, [id], locks);
            if (removed)
            {
                for (const [lockedId, index] of Object.entries(locks))
                {
                    assert.equal(removed[index], lockedId);
                }
            }
        }
    }
});
test('removing a hidden instance clears only its own persisted metadata', () =>
{
    const { layers, order } = structuredClone(fixture.hiddenRemoval);
    assert.equal(RemoveLayers(layers, order, ['new']), true);
    assert.deepEqual(layers.added, {});
    assert.deepEqual(layers.assets, { front: 'keep' });
    assert.deepEqual(layers.transforms, { front: { y: 3 } });
    assert.deepEqual(layers.hidden, ['front']);
    assert.equal([...layers.order].reverse()[layers.locked.middle], 'middle');
});
test('a refused hidden removal is atomic and locking stores the displayed index', () =>
{
    const { layers, order } = structuredClone(fixture.hiddenRemoval);
    layers.locked = { base: 3 };
    const before = structuredClone(layers);
    assert.equal(RemoveLayers(layers, order, ['new']), false);
    assert.deepEqual(layers, before);
    PinLayer(layers, order, 'front');
    assert.equal(layers.locked.front, 0);
    PinLayer(layers, order, 'front');
    assert.equal(Object.hasOwn(layers.locked, 'front'), false);
});


test('ordinary transform edits preserve extension metadata and Reset clears the whole transform', () =>
{
    const entry = fixture.metadataTransform;
    for (const region of ['layer', 'art'])
    {
        const card = { id: 'fixture-transform', art: {} };
        const target = { region, active: 'front' };
        const container = region === 'layer'
            ? (card.art.layers = { transforms: { front: structuredClone(entry.existing) } }).transforms
            : (card.art.layout = { art: structuredClone(entry.existing) });
        const key = region === 'layer' ? 'front' : 'art';
        SaveTransform(card, target, entry.edit);
        assert.deepEqual(container[key], entry.expected);
        SaveTransform(card, target, {});
        assert.equal(container[key], undefined);
    }
});
