import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from '../src/dev/studioDebugTargets.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { CreateInspector } from '../src/dev/studioDebugInspector.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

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

const ORIGIN = 'http://studio.test';
const SEED = 11;
const EXPANSION_VERSION = 2;

function seededFight()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [registries.enemies.ids()[FIRST]],
    });
}

function bridgeWindow(element)
{
    const posted = [];
    const listeners = new Map();
    const frames = [];
    const parent = {
        location: { origin: ORIGIN },
        postMessage: (message) => posted.push(message),
    };
    const win = {
        parent,
        location: { origin: ORIGIN },
        innerWidth: 100,
        innerHeight: 50,
        setTimeout: () => 0,
        document: {
            elementFromPoint: () => element,
            createElement: () => ({
                style: { setProperty() {} },
                remove() {},
            }),
            body: { append() {} },
        },
        requestAnimationFrame: (run) => frames.push(run),
        addEventListener: (type, listener) => listeners.set(type, [
            ...(listeners.get(type) ?? []),
            listener,
        ]),
    };
    const send = (kind, payload) => listeners.get('message').forEach((listener) => listener({
        source: parent,
        origin: ORIGIN,
        data: {
            channel: protocol.channel,
            version: protocol.version,
            kind,
            payload,
        },
    }));
    return {
        win,
        posted,
        listeners,
        frames,
        send,
    };
}

test('the bridge reads live values from the fight its screen mounted', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const element = fakeElement({
        selectors: [selectorOf('enemy'), '[data-eid]'],
        attributes: { 'data-eid': enemy.id },
    });
    const fake = bridgeWindow(element);
    InstallStudioDebugBridge(fake.win);
    RegisterCombatScreen(combat, {});
    fake.send(protocol.toGame.hello, { badgeText: '' });
    fake.send(toGame.inspect, { on: true });
    fake.listeners.get('pointermove')[FIRST]({
        altKey: false,
        clientX: 5,
        clientY: 6,
    });
    fake.frames.shift()();
    const hover = fake.posted.filter((message) => message.kind === toStudio.hover).at(-1);
    assert.equal(hover.payload.hit.id, enemy.enemyId);
    assert.ok(hover.payload.rows.some((row) => row.label === 'HP'));
    UnregisterCombatScreen(combat);
    SetDispatchObserver(null);
});
