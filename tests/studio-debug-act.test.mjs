// The game's half of acting on a fight: the right-click that opens Studio's menu on an enemy or a
// card while the game plays, and the drop areas Studio draws over the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import targetsConfig from '../src/dev/studioDebugTargets.json' with { type: 'json' };
import { CreateDrops } from '../src/dev/studioDebugDrops.js';
import { CreateInspector } from '../src/dev/studioDebugInspector.js';

const { toGame, toStudio } = protocol.act;
const FIRST = 0;
const RECT = {
    left: 1,
    top: 2,
    width: 30,
    height: 40,
};

function fakeElement({ selectors = [], attributes = {} })
{
    const element = {
        parentElement: null,
        matches: (selector) => selectors.includes(selector),
        getAttribute: (name) => attributes[name] ?? null,
        getBoundingClientRect: () => RECT,
        closest: (selector) => (element.matches(selector)
            ? element
            : null),
    };
    return element;
}

function ruleOf(kind)
{
    return targetsConfig.targets.find((rule) => rule.kind === kind).selector;
}

function inspectorOn(element)
{
    const listeners = new Map();
    const posted = [];
    CreateInspector({
        win: {
            innerWidth: 100,
            innerHeight: 50,
            document: { elementFromPoint: () => element },
            requestAnimationFrame: () => 0,
            addEventListener: (type, listener) => listeners.set(type, listener),
        },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => null,
        paused: () => false,
    });
    return {
        listeners,
        posted,
    };
}

function rightClick(fake, element)
{
    const stopped = [];
    fake.listeners.get('contextmenu')({
        target: element,
        clientX: 5,
        clientY: 6,
        preventDefault: () => stopped.push('default'),
        stopPropagation: () => stopped.push('stop'),
    });
    return stopped;
}

test('a right-click on an enemy or a card opens the menu while the game plays', () =>
{
    const enemy = fakeElement({
        selectors: [ruleOf('enemy')],
        attributes: { 'data-eid': 'e1' },
    });
    const fake = inspectorOn(enemy);
    assert.deepEqual(rightClick(fake, enemy), ['default', 'stop']);
    assert.equal(fake.posted[FIRST][FIRST], protocol.inspectMessages.toStudio.menu);
    assert.equal(fake.posted[FIRST][1].hit.kind, 'enemy');
});

test('a right-click on anything else is left to the game unless it is being inspected', () =>
{
    const status = fakeElement({
        selectors: [ruleOf('status')],
        attributes: { 'data-status-id': 'burn' },
    });
    const fake = inspectorOn(status);
    assert.deepEqual(rightClick(fake, status), []);
    assert.equal(fake.posted.length, 0);
});

test('Studio asks and the game answers with the rect of every drop zone it finds', () =>
{
    const zones = targetsConfig.drops.zones;
    const elements = new Map(zones.map((zone) => [
        zone.selector,
        fakeElement({ attributes: { 'data-eid': 'e1' } }),
    ]));
    const posted = [];
    const drops = CreateDrops({
        win: {
            innerWidth: 100,
            innerHeight: 50,
            document: { querySelectorAll: (selector) => [elements.get(selector)] },
        },
        post: (kind, payload) => posted.push([kind, payload]),
    });
    drops.handlers[toGame.dropTargets]();
    const [kind, payload] = posted[FIRST];
    assert.equal(kind, toStudio.dropTargets);
    assert.deepEqual(payload.viewport, {
        width: 100,
        height: 50,
    });
    assert.deepEqual(payload.targets.map((target) => target.zone), zones.map((zone) => zone.zone));
    assert.equal(payload.targets.find((target) => target.zone === 'combatant').instance, 'e1');
    assert.deepEqual(payload.targets.find((target) => target.pile === 'draw').rect, RECT);
});
