import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyDesignDrop, DesignDragPayload, ParseDesignDragPayload } from '../tools/score-studio/studio/designDrag.js';

test('saved artwork and trim drag payloads dispatch to their matching handler', () =>
{
    const calls = [];
    const handlers = {
        art: id => { calls.push(['art', id]); return 'new-layer'; },
        trim: id => { calls.push(['trim', id]); return true; },
    };
    for (const [kind, id] of [['art', 'health'], ['trim', 'gold']])
    {
        assert.equal(ApplyDesignDrop(ParseDesignDragPayload(DesignDragPayload(kind, id)), handlers), true);
    }
    assert.deepEqual(calls, [['art', 'health'], ['trim', 'gold']]);
    assert.equal(ParseDesignDragPayload('{bad'), null);
    assert.equal(ParseDesignDragPayload(DesignDragPayload('unknown', 'x')), null);
    assert.equal(ApplyDesignDrop({ kind: 'art', id: 'bad' }, { art: () => null }), false);
});
import { AddLayer } from '../tools/score-studio/studio/designLayerState.js';
import { PinnedStack } from '../src/ui/cardDesignGeometry.js';

test('adding a dragged preset keeps pinned top slots', () =>
{
    const layers = { locked: { locked: 0 } };
    const topFirst = ['locked', 'other'];
    const id = AddLayer(layers, topFirst, 'health', { artLibrary: { health: {} } });
    assert.ok(id);
    assert.equal(PinnedStack([...layers.order].reverse(), layers.locked)[0], 'locked');
    assert.equal(layers.added[id], 'health');
});
