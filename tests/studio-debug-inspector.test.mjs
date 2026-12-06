import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from '../src/dev/studioDebugTargets.json' with { type: 'json' };
import { CreateInspector } from '../src/dev/studioDebugInspector.js';

const { toGame, toStudio } = protocol.inspectMessages;
const FIRST = 0;

function selectorOf(kind, index = FIRST)
{
    return config.targets.filter((rule) => rule.kind === kind)[index].selector;
}

// A fake element: it matches the selectors it is given, reads its attributes and has a parent.
function fakeElement({
    selectors = [],
    attributes = {},
    parent = null,
    rect = {
        left: 1,
        top: 2,
        width: 3,
        height: 4,
    },
})
{
    const element = {
        parentElement: parent,
        matches: (selector) => selectors.includes(selector),
        getAttribute: (name) => attributes[name] ?? null,
        getBoundingClientRect: () => rect,
        closest(selector)
        {
            for (let current = element; current; current = current.parentElement)
            {
                if (current.matches(selector))
                {
                    return current;
                }
            }
            return null;
        },
    };
    return element;
}

function fakeInspectWindow(element)
{
    const listeners = new Map();
    const frames = [];
    const win = {
        innerWidth: 100,
        innerHeight: 50,
        document: { elementFromPoint: () => element },
        requestAnimationFrame: (run) => frames.push(run),
        addEventListener: (type, listener) => listeners.set(type, listener),
    };
    return { win, listeners, frames };
}

test('hover reports the object under the pointer once, and again only when it changes', () =>
{
    const element = fakeElement({
        selectors: [selectorOf('hud', 1)],
        attributes: { 'data-ui-component': 'some-part' },
    });
    const fake = fakeInspectWindow(element);
    const posted = [];
    CreateInspector({
        win: fake.win,
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => null,
        paused: () => false,
    });
    const move = fake.listeners.get('pointermove');
    move({ altKey: false, clientX: 5, clientY: 6 });
    assert.equal(posted.length, 0, 'nothing is inspected without Alt, Pause or the button');
    fake.frames.shift()();
    assert.equal(posted.length, 0);
    move({ altKey: true, clientX: 5, clientY: 6 });
    fake.frames.shift()();
    assert.equal(posted.length, 1);
    assert.equal(posted[FIRST][FIRST], toStudio.hover);
    assert.equal(posted[FIRST][1].hit.id, 'some-part');
    assert.deepEqual(posted[FIRST][1].viewport, { width: 100, height: 50 });
    move({ altKey: true, clientX: 5, clientY: 6 });
    fake.frames.shift()();
    assert.equal(posted.length, 1, 'the same object is not sent twice');
});

test('the Inspect message turns inspect on and a right-click asks Studio for the menu', () =>
{
    const element = fakeElement({
        selectors: [selectorOf('hud', 1)],
        attributes: { 'data-ui-component': 'some-part' },
    });
    const fake = fakeInspectWindow(element);
    const posted = [];
    const inspector = CreateInspector({
        win: fake.win,
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => null,
        paused: () => false,
    });
    const stopped = [];
    const press = () => fake.listeners.get('contextmenu')({
        target: element,
        clientX: 7,
        clientY: 8,
        preventDefault: () => stopped.push('prevent'),
        stopPropagation: () => stopped.push('stop'),
    });
    press();
    assert.deepEqual(stopped, [], 'the game keeps its own right-click when not inspecting');
    inspector.handlers[toGame.inspect]({ on: true });
    press();
    assert.deepEqual(stopped, ['prevent', 'stop']);
    assert.equal(posted.at(-1)[FIRST], toStudio.menu);
    assert.deepEqual(posted.at(-1)[1].point, { x: 7, y: 8 });
});
