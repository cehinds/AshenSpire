import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

const { watch } = protocol;
const ORIGIN = 'http://studio.test';
const SEED = 11;
const EXPANSION_VERSION = 2;
const FIRST = 0;
const CHOSEN_SEED = 'chosen-seed';

function fakeWindow()
{
    const posted = [];
    const listeners = [];
    const parent = {
        location: { origin: ORIGIN },
        postMessage: (message) => posted.push(message),
    };
    const win = {
        setTimeout: () => 0,
        parent,
        location: { origin: ORIGIN },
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
        classId: 'reaver',
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: ['wanderingSoldier'],
    });
}

function kindsOf(fake)
{
    return fake.posted.map((message) => message.kind);
}

test.afterEach(() => SetDispatchObserver(null));

test('a fight showing posts its seed and its first snapshot, after ready', () =>
{
    const fake = fakeWindow();
    const params = new URLSearchParams({ [watch.fight.seedParam]: CHOSEN_SEED });
    InstallStudioDebugBridge(fake.win, params);
    const combat = seededFight();
    RegisterCombatScreen(combat, {});
    assert.deepEqual(kindsOf(fake), [
        protocol.toStudio.ready,
        watch.toStudio.fight,
        watch.toStudio.snapshot,
    ]);
    assert.equal(fake.posted[1].payload.seed, CHOSEN_SEED);
    UnregisterCombatScreen(combat);
});

test('an address without a seed reports the game default', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = seededFight();
    RegisterCombatScreen(combat, {});
    assert.equal(fake.posted[1].payload.seed, watch.fight.defaultSeed);
    UnregisterCombatScreen(combat);
});

test('every command is followed by a snapshot of the new state', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = seededFight();
    RegisterCombatScreen(combat, {});
    const card = combat.piles.hand[FIRST];
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        targetId: combat.enemies[FIRST].id,
    });
    const kinds = kindsOf(fake);
    assert.equal(kinds.at(-1), watch.toStudio.snapshot);
    assert.ok(kinds.includes(protocol.toStudio.events));
    const last = fake.posted.at(-1).payload.state;
    assert.equal(last.piles.hand.length, combat.piles.hand.length);
    UnregisterCombatScreen(combat);
});

test('Studio can ask for a snapshot', () =>
{
    const fake = fakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = seededFight();
    RegisterCombatScreen(combat, {});
    const before = fake.posted.length;
    send(fake, watch.toGame.snapshot);
    assert.equal(fake.posted.length, before + 1);
    assert.equal(fake.posted.at(-1).kind, watch.toStudio.snapshot);
    UnregisterCombatScreen(combat);
});

function fakeScreen(combat)
{
    const calls = [];
    RegisterCombatScreen(combat, {
        Mounted: () => true,
        Ready: () => true,
        Prepare: (intent) => calls.push(intent.type),
        Settle: () => calls.push('settled'),
        Abort: () => calls.push('aborted'),
    });
    return calls;
}

function playHand(combat, count)
{
    return Array.from({ length: count }, (unused, index) => (
        {
            type: 'playCard',
            cardInstanceId: combat.piles.hand[index].instanceId,
            targetId: combat.enemies[FIRST].id,
        }
    ));
}

function eventTypes(fake)
{
    return fake.posted
        .filter((message) => message.kind === protocol.toStudio.events)
        .flatMap((message) => message.payload.events.map((event) => event.type));
}

test('a replay plays the commands in order and leaves the game paused', () =>
{
    const original = fakeWindow();
    InstallStudioDebugBridge(original.win, new URLSearchParams());
    const first = seededFight();
    RegisterCombatScreen(first, {});
    const commands = playHand(first, 2);
    commands.forEach((intent) => dispatch(first, intent));
    SetDispatchObserver(null);

    const replayed = fakeWindow();
    const gate = InstallStudioDebugBridge(replayed.win, new URLSearchParams());
    const second = seededFight();
    const calls = fakeScreen(second);
    send(replayed, watch.toGame.replay, { commands });

    assert.deepEqual(calls, ['playCard', 'settled', 'playCard', 'settled']);
    assert.equal(gate.Snapshot().mode, protocol.modes.paused);
    assert.deepEqual(eventTypes(replayed), eventTypes(original));
    const done = replayed.posted.find((message) => message.kind === watch.toStudio.replayDone);
    assert.equal(done.payload.played, commands.length);
    assert.equal(
        JSON.stringify(replayed.posted.filter((m) => m.kind === watch.toStudio.snapshot).at(-1)
            .payload.state),
        JSON.stringify(original.posted.filter((m) => m.kind === watch.toStudio.snapshot).at(-1)
            .payload.state),
    );
    UnregisterCombatScreen(second);
});

test('an empty replay still pauses and reports done', () =>
{
    const fake = fakeWindow();
    const gate = InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = seededFight();
    fakeScreen(combat);
    send(fake, watch.toGame.replay, { commands: [] });
    assert.equal(gate.Snapshot().mode, protocol.modes.paused);
    assert.equal(fake.posted.at(-1).kind, watch.toStudio.replayDone);
    UnregisterCombatScreen(combat);
});

test('a replay before any fight shows does nothing', () =>
{
    const fake = fakeWindow();
    const gate = InstallStudioDebugBridge(fake.win, new URLSearchParams());
    send(fake, watch.toGame.replay, { commands: [{ type: 'endTurn' }] });
    assert.equal(gate.Snapshot().mode, protocol.modes.running);
});
