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
import {
    HasDispatchObserver,
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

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
    const timers = [];
    const win = {
        setTimeout: (run) => timers.push(run),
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
    return { win, parent, posted, listeners, timers };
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

function fakeScreen(combat, overrides = {})
{
    const calls = [];
    RegisterCombatScreen(combat, {
        Mounted: () => true,
        Ready: () => true,
        Prepare: (intent) => calls.push(['begin', intent.type]),
        Settle: (events) => calls.push(['settle', events.length]),
        Abort: () => calls.push(['abort']),
        ...overrides,
    });
    return calls;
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
    assert.equal(gate.Decide(PLAY), Verdict.hold, 'stepping a held command allows no other');
    assert.equal(gate.Decide(PLAY, true), Verdict.stepped);
    assert.deepEqual(gate.Step(), { intent: END_TURN, id: 2 });
    assert.equal(gate.Step(), null);
    assert.equal(gate.Decide(PLAY), Verdict.stepped, 'with nothing held Step allows the next');
    assert.equal(gate.Decide(PLAY), Verdict.hold);
    assert.deepEqual(gate.Run(), []);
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
    const calls = fakeScreen(combat);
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
    assert.deepEqual(calls.map(([step]) => step), ['begin', 'settle']);
    send(fake, protocol.toGame.run);
    assert.deepEqual(calls.map(([step]) => step), ['begin', 'settle', 'begin', 'abort']);
    const all = postedOf(fake, protocol.toStudio.command);
    assert.equal(all.length, 2);
    assert.equal(all[1].payload.heldId, 2);
    assert.ok(all[1].payload.error, 'a held command that is no longer legal shows the refusal');
});

test('a released command settles the screen with its events, as its own plays do', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    const calls = fakeScreen(combat);
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN));
    send(fake, protocol.toGame.step);
    assert.deepEqual(calls[0], ['begin', 'endTurn']);
    assert.equal(calls[1][0], 'settle');
    assert.ok(calls[1][1] > 0);
});

test('held commands wait for a busy screen and play when it is ready', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    let ready = false;
    const calls = fakeScreen(combat, { Ready: () => ready });
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN));
    send(fake, protocol.toGame.step);
    assert.equal(calls.length, 0);
    assert.equal(fake.timers.length, 1);
    ready = true;
    fake.timers.shift()();
    assert.equal(calls.length, 2);
});

test('a fresh command cannot take the place of a held one while the screen is busy', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    let ready = false;
    fakeScreen(combat, { Ready: () => ready });
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN), { message: protocol.gate.heldMessage });
    send(fake, protocol.toGame.step);
    assert.throws(
        () => dispatch(combat, { type: 'flask' }),
        { message: protocol.gate.heldMessage },
        'a command that arrives while the held one waits is held, not run',
    );
    ready = true;
    fake.timers.shift()();
    const played = postedOf(fake, protocol.toStudio.command);
    assert.equal(played.length, 1);
    assert.equal(played[0].payload.heldId, 1);
    assert.equal(played[0].payload.intent.type, END_TURN.type);
    const held = postedOf(fake, protocol.toStudio.held);
    assert.deepEqual(held.map((entry) => entry.payload.id), [1, 2]);
    assert.equal(postedOf(fake, protocol.toStudio.state).at(-1).payload.held, 1);
});

test('held commands are dropped when their fight unmounts, never played into the old fight', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    const calls = fakeScreen(combat);
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN));
    const turnBefore = combat.turn;
    UnregisterCombatScreen(combat);
    assert.deepEqual(postedOf(fake, protocol.toStudio.dropped).map((drop) => drop.payload.id), [1]);
    send(fake, protocol.toGame.run);
    assert.equal(postedOf(fake, protocol.toStudio.command).length, 0);
    assert.equal(calls.length, 0);
    assert.equal(combat.turn, turnBefore);
});

test('a command held on a fight whose screen is gone is dropped at release', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win);
    const combat = seededFight();
    fakeScreen(combat, { Mounted: () => false });
    send(fake, protocol.toGame.pause);
    assert.throws(() => dispatch(combat, END_TURN));
    send(fake, protocol.toGame.step);
    assert.equal(postedOf(fake, protocol.toStudio.dropped).length, 1);
    assert.equal(postedOf(fake, protocol.toStudio.command).length, 0);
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
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } };
    assert.equal(SafeData(loop).self, protocol.limits.circularMark);
    assert.equal(SafeData({ run() {} }).run, undefined);
    assert.equal(SafeData(deep).a.b.c.d.e.f.g.h, protocol.limits.cutMark);
    assert.deepEqual(SafeData(new Map([['k', 1]])), { k: 1 });
});
