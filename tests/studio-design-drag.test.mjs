import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyDesignDrop, DesignDragPayload, DesignReplacementId, ParseDesignDragPayload } from '../tools/score-studio/studio/designDrag.js';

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
import { WireDesignPointerDrag } from '../tools/score-studio/studio/designDrag.js';

test('pointer drag dispatches the selected component only when dropped on the card', () =>
{
    const listeners = {};
    const emitted = [];
    const doc = {
        defaultView: { AbortController, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } } },
        addEventListener: (name, callback) => { listeners[name] = callback; },
        elementFromPoint: () => ({ closest: selector => selector === '#inspector-card-preview' }),
        dispatchEvent: event => emitted.push(event),
    };
    const source = { draggable: true, ownerDocument: doc,
        addEventListener: (name, callback) => { listeners[name] = callback; } };
    WireDesignPointerDrag(source, () => ({ kind: 'art', id: 'health' }));
    let prevented = false;
    listeners.pointerdown({ button: 0, pointerId: 1, clientX: 10, clientY: 10,
        preventDefault: () => { prevented = true; } });
    listeners.pointerup({ pointerId: 1, clientX: 70, clientY: 40 });
    assert.equal(prevented, true);
    assert.deepEqual(emitted[0].detail, { kind: 'art', id: 'health' });
    assert.equal(emitted[0].type, 'studio-design-pointer-drop');
});

test('short gestures and drops away from the card do not apply a component', () =>
{
    const handlers = {};
    let applied = 0;
    const doc = {
        defaultView: { AbortController, CustomEvent: class {} },
        addEventListener: (name, callback) => { handlers[name] = callback; },
        elementFromPoint: () => ({ closest: () => false }),
        dispatchEvent: () => { applied += 1; },
    };
    const source = { draggable: true, ownerDocument: doc,
        addEventListener: (name, callback) => { handlers[name] = callback; } };
    WireDesignPointerDrag(source, () => ({ kind: 'trim', id: 'gold' }));
    const down = { button: 0, pointerId: 4, clientX: 0, clientY: 0, preventDefault() {} };
    handlers.pointerdown(down);
    handlers.pointerup({ pointerId: 4, clientX: 1, clientY: 1 });
    handlers.pointerdown(down);
    handlers.pointerup({ pointerId: 4, clientX: 50, clientY: 50 });
    assert.equal(applied, 0);
});

test('native drag start cancels pointer fallback to avoid a second drop', () =>
{
    const doc = new EventTarget();
    doc.defaultView = { AbortController, CustomEvent };
    doc.elementFromPoint = () => ({ closest: () => true });
    const source = new EventTarget();
    source.draggable = true;
    source.ownerDocument = doc;
    let drops = 0;
    doc.addEventListener('studio-design-pointer-drop', () => { drops += 1; });
    WireDesignPointerDrag(source, () => ({ kind: 'art', id: 'health' }));
    const down = new Event('pointerdown', { cancelable: true });
    Object.assign(down, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    source.dispatchEvent(down);
    source.dispatchEvent(new Event('dragstart'));
    const up = new Event('pointerup');
    Object.assign(up, { pointerId: 1, clientX: 40, clientY: 40 });
    doc.dispatchEvent(up);
    assert.equal(drops, 0);
});


test('a layer replacement accepts an artwork ID but never a trim or malformed payload', () =>
{
    assert.equal(DesignReplacementId(DesignDragPayload('art', 'icon.health')), 'icon.health');
    assert.equal(DesignReplacementId(DesignDragPayload('trim', 'gold')), null);
    assert.equal(DesignReplacementId('icon.health'), null);
});
