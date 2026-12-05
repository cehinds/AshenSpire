import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { CreateGate, Verdict } from '../src/dev/studioDebugGate.js';
import { StudioDebugRequested } from '../src/dev/studioDebugFlag.js';
import { SafeData } from '../src/dev/studioDebugSafe.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { HasDispatchObserver, SetDispatchObserver } from '../src/engine/dispatchObserver.js';

const ORIGIN = 'http://studio.test';
const PLAY = { type: 'playCard' };
const END_TURN = { type: 'endTurn' };
const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const HOUSEKEEPING = { type: protocol.gate.ungatedIntents[0] };

function fakeWindow(origin = ORIGIN)
{
    const posted = [];
    const listeners = [];
    const parent = {
        location: { origin },
        postMessage: (message, targetOrigin) => posted.push({ message, targetOrigin }),
    };
    const win = {
        parent,
        location: { origin },
        document: {
            createElement: () => ({
                style: { setProperty() {} },
                remove() {},
            }),
            body: { append() {} },
        },
        addEventListener: (type, listener) => listeners.push(listener),
    };
    return { win, parent, posted, listeners };
}

function send(fake, kind, payload)
{
    fake.listeners.forEach((listener) => listener({
        source: fake.parent,
        origin: ORIGIN,
        data: {
            channel: protocol.channel,
            version: protocol.version,
            kind,
            payload,
        },
    }));
}

function seededFight()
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
        enemyIds: [ENEMY_ID],
    });
}

function postedKinds(fake)
{
    return fake.posted.map((entry) => entry.message.kind);
}

test.afterEach(() => SetDispatchObserver(null));

test('the opt-in flag is the only way in', () =>
{
    const flagged = new URLSearchParams({ [protocol.flag.param]: protocol.flag.value });
    assert.equal(StudioDebugRequested(flagged), true);
    assert.equal(StudioDebugRequested(new URLSearchParams('')), false);
});

test('a game that is not inside a same-origin parent installs nothing', () =>
{
    const alone = { location: { origin: ORIGIN } };
    alone.parent = alone;
    assert.equal(InstallStudioDebugBridge(alone), null);
    const foreign = fakeWindow();
    foreign.parent.location = new Proxy({}, {
        get()
        {
            throw new Error('cross-origin');
        },
    });
    assert.equal(InstallStudioDebugBridge(foreign.win), null);
    assert.equal(HasDispatchObserver(), false);
});

test('the gate runs, holds, steps one command and resumes', () =>
{
    const gate = CreateGate();
    assert.equal(gate.Decide(PLAY), Verdict.run);
    gate.Pause();
    assert.equal(gate.Decide(HOUSEKEEPING), Verdict.run);
    assert.equal(gate.Decide(PLAY), Verdict.hold);
    gate.Hold({ intent: PLAY });
    gate.Hold({ intent: END_TURN });
    assert.deepEqual(gate.Step(), { intent: PLAY, id: 1 });
    assert.equal(gate.Decide(PLAY), Verdict.stepped);
    assert.equal(gate.Decide(PLAY), Verdict.hold);
    assert.deepEqual(gate.Run(), [{ intent: END_TURN, id: 2 }]);
    assert.equal(gate.Decide(PLAY), Verdict.run);
    assert.deepEqual(gate.Snapshot(), {
        mode: protocol.modes.running,
        permits: 0,
        held: 0,
    });
});

function postedOf(fake, kind)
{
    return fake.posted
        .map((entry) => entry.message)
        .filter((message) => message.kind === kind);
}

test('Step plays the oldest held command through dispatch and Run plays the rest', () =>
{
    const fake = fakeWindow();
    assert.ok(InstallStudioDebugBridge(fake.win));
    assert.equal(fake.posted[0].message.kind, protocol.toStudio.ready);
    assert.equal(fake.posted[0].targetOrigin, ORIGIN);
    const combat = seededFight();
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN), { message: protocol.gate.heldMessage });
    assert.throws(() => dispatch(combat, END_TURN), { message: protocol.gate.heldMessage });
    assert.equal(combat.turn, 1);
    assert.deepEqual(postedOf(fake, protocol.toStudio.held).map((held) => held.payload.id), [1, 2]);
    send(fake, protocol.toGame.step);
    const played = postedOf(fake, protocol.toStudio.command);
    assert.equal(played.length, 1);
    assert.equal(played[0].payload.heldId, 1);
    assert.ok(postedOf(fake, protocol.toStudio.events).length > 0);
    assert.equal(postedOf(fake, protocol.toStudio.state).at(-1).payload.held, 1);
    send(fake, protocol.toGame.run);
    const all = postedOf(fake, protocol.toStudio.command);
    assert.equal(all.length, 2);
    assert.equal(all[1].payload.heldId, 2);
    assert.ok(all[1].payload.error, 'a held command that is no longer legal shows the refusal');
});

test('a stepped event row carries the cause that made it', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    dispatch(combat, END_TURN);
    const events = postedOf(fake, protocol.toStudio.events)[0].payload;
    assert.equal(events.causes.length, events.events.length);
    assert.ok(events.causes.some((cause) => cause?.rowId !== undefined));
    assert.ok(postedOf(fake, protocol.toStudio.command)[0].payload.causeId > 0);
});

test('messages from another window or origin are ignored', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const before = fake.posted.length;
    fake.listeners.forEach((listener) => listener({
        source: {},
        origin: ORIGIN,
        data: {
            channel: protocol.channel,
            version: protocol.version,
            kind: protocol.toGame.pause,
        },
    }));
    fake.listeners.forEach((listener) => listener({
        source: fake.parent,
        origin: 'http://elsewhere.test',
        data: {
            channel: protocol.channel,
            version: protocol.version,
            kind: protocol.toGame.pause,
        },
    }));
    assert.equal(fake.posted.length, before);
});

test('SafeData caps depth, marks cycles and drops functions', () =>
{
    const loop = { name: 'loop' };
    loop.self = loop;
    const deep = { a: { b: { c: { d: { e: { f: 1 } } } } } };
    assert.equal(SafeData(loop).self, protocol.limits.circularMark);
    assert.equal(SafeData({ run() {} }).run, undefined);
    assert.equal(SafeData(deep).a.b.c.d.e, protocol.limits.cutMark);
    assert.deepEqual(SafeData(new Map([['k', 1]])), { k: 1 });
});
