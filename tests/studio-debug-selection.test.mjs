// Selection sync in the game: a press reports the object under it, and a highlight outlines
// every live instance of the objects Studio selected. A fake window stands in for the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import targetsConfig from '../src/dev/studioDebugTargets.json' with { type: 'json' };
import { CreateSelection } from '../src/dev/studioDebugSelection.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';

const { toGame, toStudio, mark } = protocol.selection;
const FIRST = 0;
const CARD_RULE = targetsConfig.targets.find((rule) => rule.kind === 'card');
const HUD_RULE = targetsConfig.targets.find((rule) => rule.kind === 'hud');
const MAIN_BUTTON = 0;
const OTHER_BUTTON = 2;
const SEED = 11;
const CLASS_ID = 'reaver';
const EXPANSION_VERSION = 2;

function anEnemyId()
{
    return createRegistries(contentBundle).enemies.ids()[FIRST];
}

function seededFight(enemyId)
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [enemyId],
    });
}

function fakeElement({ selectors, attributes = {} })
{
    const own = { ...attributes };
    const element = {
        parentElement: null,
        selectors,
        own,
        matches: (selector) => selectors.includes(selector),
        getAttribute: (name) => own[name] ?? null,
        setAttribute: (name, value) =>
        {
            own[name] = value;
        },
        removeAttribute: (name) =>
        {
            delete own[name];
        },
        closest(selector)
        {
            return element.matches(selector)
                ? element
                : null;
        },
    };
    return element;
}

function cardElement(cardId, instanceId)
{
    return fakeElement({
        selectors: [CARD_RULE.selector],
        attributes: {
            'data-card-id': cardId,
            'data-instance-id': instanceId,
        },
    });
}

function fakeWindow(elements)
{
    const listeners = new Map();
    const frames = [];
    const mutationWatchers = [];
    const styles = new Map();
    const document = {
        head: { append: (style) => styles.set(style.id, style) },
        body: {},
        getElementById: (id) => styles.get(id) ?? null,
        createElement: () => ({}),
        querySelectorAll(selector)
        {
            if (selector === `[${mark.attribute}]`)
            {
                return elements.filter((element) => mark.attribute in element.own);
            }
            return elements.filter((element) => element.selectors.includes(selector));
        },
    };
    return {
        win: {
            document,
            requestAnimationFrame: (run) => frames.push(run),
            addEventListener: (type, listener) => listeners.set(type, listener),
            MutationObserver: class
            {
                constructor(run)
                {
                    mutationWatchers.push(run);
                }

                observe()
                {
                    return undefined;
                }
            },
        },
        listeners,
        frames,
        mutationWatchers,
        styles,
    };
}

function install(elements)
{
    const fake = fakeWindow(elements);
    const posted = [];
    const selection = CreateSelection({
        win: fake.win,
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => null,
    });
    return {
        ...fake,
        posted,
        selection,
    };
}

function paintNow(frames)
{
    frames.splice(FIRST).forEach((run) => run());
}

test('a press on a card reports the object under it', () =>
{
    const element = cardElement('test-card-a', 'inst-1');
    const fake = install([element]);
    fake.listeners.get(protocol.selection.pickEvent)({
        target: element,
        button: MAIN_BUTTON,
    });
    assert.equal(fake.posted.length, 1);
    const [kind, payload] = fake.posted[FIRST];
    assert.equal(kind, toStudio.pick);
    assert.equal(payload.hit.kind, 'card');
    assert.equal(payload.hit.id, 'test-card-a');
    assert.equal(payload.hit.instance, 'inst-1');
});

test('only a primary press on a reportable object is sent, and not while unlinked', () =>
{
    const card = cardElement('test-card-a', 'inst-1');
    const hud = fakeElement({
        selectors: [HUD_RULE.selector],
        attributes: { 'data-ui-component': 'some-part' },
    });
    const fake = install([card, hud]);
    const press = fake.listeners.get(protocol.selection.pickEvent);
    press({
        target: card,
        button: OTHER_BUTTON,
    });
    press({
        target: hud,
        button: MAIN_BUTTON,
    });
    assert.equal(fake.posted.length, 0, 'a right press and a HUD part are not reported');
    fake.selection.handlers[toGame.link]({ on: false });
    press({
        target: card,
        button: MAIN_BUTTON,
    });
    assert.equal(fake.posted.length, 0, 'an unlinked game reports nothing');
});

test('a highlight marks every live instance of the record and clears with an empty list', () =>
{
    const first = cardElement('test-card-a', 'inst-1');
    const second = cardElement('test-card-a', 'inst-2');
    const other = cardElement('test-card-b', 'inst-3');
    const fake = install([first, second, other]);
    fake.selection.handlers[toGame.highlight]({
        targets: [
            {
                kind: 'card',
                id: 'test-card-a',
            },
        ],
    });
    paintNow(fake.frames);
    assert.ok(mark.attribute in first.own);
    assert.ok(mark.attribute in second.own);
    assert.ok(!(mark.attribute in other.own));
    assert.ok(fake.styles.has(mark.styleId), 'the outline rule is in the game');
    fake.selection.handlers[toGame.highlight]({ targets: [] });
    paintNow(fake.frames);
    assert.ok(!(mark.attribute in first.own));
    assert.ok(!(mark.attribute in second.own));
});

test('the link switch clears the marks and a redraw of the fight marks new elements', () =>
{
    const first = cardElement('test-card-a', 'inst-1');
    const elements = [first];
    const fake = install(elements);
    fake.selection.handlers[toGame.highlight]({
        targets: [
            {
                kind: 'card',
                id: 'test-card-a',
            },
        ],
    });
    paintNow(fake.frames);
    fake.selection.handlers[toGame.link]({ on: false });
    paintNow(fake.frames);
    assert.ok(!(mark.attribute in first.own));
    fake.selection.handlers[toGame.link]({ on: true });
    const drawn = cardElement('test-card-a', 'inst-9');
    elements.push(drawn);
    fake.mutationWatchers.forEach((run) => run());
    paintNow(fake.frames);
    assert.ok(mark.attribute in first.own);
    assert.ok(mark.attribute in drawn.own);
});

test('an enemy is found by its record id and its Watch row is the fighter row', () =>
{
    const combat = seededFight(anEnemyId());
    const [enemy] = combat.enemies;
    const rule = targetsConfig.targets.find((entry) => entry.kind === 'enemy');
    const element = fakeElement({
        selectors: [rule.selector],
        attributes: { 'data-eid': enemy.id },
    });
    const fake = fakeWindow([element]);
    const posted = [];
    const selection = CreateSelection({
        win: fake.win,
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => combat,
    });
    fake.listeners.get(protocol.selection.pickEvent)({
        target: element,
        button: MAIN_BUTTON,
    });
    const [, payload] = posted[FIRST];
    assert.equal(payload.hit.id, enemy.enemyId);
    assert.equal(payload.watch, `${enemy.id}.hp`);
    selection.handlers[toGame.highlight]({
        targets: [
            {
                kind: 'enemy',
                id: enemy.enemyId,
            },
        ],
    });
    paintNow(fake.frames);
    assert.ok(mark.attribute in element.own, 'selecting the enemy record outlines that enemy');
});
