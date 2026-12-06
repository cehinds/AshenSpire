import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { FakeWindow, SeededFight, SendToGame } from './helpers/studioDebugFake.mjs';
import { dispatch } from '../src/engine/combat.js';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';
import {
    AddressParts,
    ReplayAddress,
} from '../tools/score-studio/studio/playDebug/replayAddress.js';
import {
    CreateCollector,
    IsGatedIntent,
    DigestEvents,
} from '../tools/score-studio/studio/playDebug/replayCollector.js';

const { watch } = protocol;
const FIRST = 0;
const END_TURN = { type: 'endTurn' };
const PAGE = 'index.html';
const SETUP = '{"enemies":[]}';
const SEED = 'seed-one';

const PLAYS = 2;

function playFirstCard(combat)
{
    const intent = {
        type: 'playCard',
        cardInstanceId: combat.piles.hand[FIRST].instanceId,
        targetId: combat.enemies[FIRST].id,
    };
    dispatch(combat, intent);
    return intent;
}

function collected(fake)
{
    const collector = CreateCollector();
    fake.posted.forEach((message) => collector.Feed(message.kind, message.payload));
    return collector.Commands();
}

test.afterEach(() => SetDispatchObserver(null));

test('the same fight gives the same digest, and a different one does not', () =>
{
    const events = [{ type: 'a', amount: 1 }];
    assert.equal(DigestEvents(events), DigestEvents([{ type: 'a', amount: 1 }]));
    assert.notEqual(DigestEvents(events), DigestEvents([{ type: 'a', amount: 2 }]));
    assert.equal(DigestEvents(undefined), DigestEvents([]));
});

test('housekeeping and refused commands are not recorded', () =>
{
    const collector = CreateCollector();
    collector.Feed(protocol.toStudio.command, {
        seq: 1,
        intent: { type: 'a' },
        housekeeping: true,
    });
    collector.Feed(protocol.toStudio.command, {
        seq: 2,
        intent: { type: 'b' },
        error: 'refused',
    });
    collector.Feed(protocol.toStudio.command, {
        seq: 3,
        intent: { type: 'c' },
    });
    collector.Feed(protocol.toStudio.events, {
        seq: 3,
        events: [{ type: 'x' }],
    });
    assert.deepEqual(collector.Commands().map((command) => command.intent.type), ['c']);
    assert.equal(collector.Commands()[FIRST].digest, DigestEvents([{ type: 'x' }]));
});

test('replaying a recorded fight gives the same event stream, step for step', () =>
{
    const original = FakeWindow();
    InstallStudioDebugBridge(original.win, new URLSearchParams());
    const first = SeededFight();
    RegisterCombatScreen(first, {});
    const commands = [
        ...Array.from({ length: PLAYS }, () => playFirstCard(first)),
        END_TURN,
    ];
    dispatch(first, END_TURN);
    UnregisterCombatScreen(first);
    SetDispatchObserver(null);
    const recorded = collected(original);

    const replayed = FakeWindow();
    InstallStudioDebugBridge(replayed.win, new URLSearchParams());
    const second = SeededFight();
    RegisterCombatScreen(second, {
        Mounted: () => true,
        Ready: () => true,
        Prepare: () => undefined,
        Settle: () => undefined,
        Abort: () => undefined,
    });
    SendToGame(replayed, watch.toGame.replay, { commands: recorded.map((c) => c.intent) });
    const again = collected(replayed);
    UnregisterCombatScreen(second);

    assert.equal(recorded.length, commands.length);
    assert.deepEqual(again.map((c) => c.digest), recorded.map((c) => c.digest));
    assert.ok(recorded.every((command) => command.digest !== ''));
});

test('a different command changes the digest', () =>
{
    const first = SeededFight();
    const second = SeededFight();
    const played = dispatch(first, {
        type: 'playCard',
        cardInstanceId: first.piles.hand[FIRST].instanceId,
        targetId: first.enemies[FIRST].id,
    }).events;
    const ended = dispatch(second, END_TURN).events;
    assert.notEqual(DigestEvents(played), DigestEvents(ended));
});

test('an address splits into the setup and the other params, and joins back with the seed', () =>
{
    const address = `${PAGE}?shot=combat&shotClass=x&fightSetup=${encodeURIComponent(SETUP)}`
        + '&studioDebug=1&studioReload=5&shotSeed=old';
    const parts = AddressParts(address);
    assert.equal(parts.setup, SETUP);
    assert.deepEqual(parts.params, {
        shot: 'combat',
        shotClass: 'x',
    });
    const back = ReplayAddress(address, {
        ...parts,
        seed: SEED,
    });
    const query = new URLSearchParams(back.slice(back.indexOf('?') + 1));
    assert.ok(back.startsWith(`${PAGE}?`));
    assert.equal(query.get('shotSeed'), SEED);
    assert.equal(query.get('fightSetup'), SETUP);
    assert.equal(query.get('shot'), 'combat');
    assert.equal(query.has('studioReload'), false);
});

function sampleReplay(name)
{
    return {
        name,
        notes: 'a note',
        seed: SEED,
        setup: SETUP,
        params: { shot: 'combat' },
        commands: [END_TURN],
        checks: ['abc'],
    };
}

test('replays are saved, exported, imported and copied as text', async () =>
{
    const stored = new Map();
    globalThis.location = {
        hostname: 'localhost',
        pathname: '/tools/score-studio/',
    };
    globalThis.localStorage = {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
    };
    const store = await import('../tools/score-studio/studio/playDebug/replayStore.js');
    const saved = store.AddReplay(sampleReplay('one'));
    store.AddReplay(sampleReplay('two'));
    store.UpdateReplay(saved.id, { name: 'uno' });
    assert.deepEqual(store.Replays().map((record) => record.name), ['uno', 'two']);

    const exported = JSON.parse(JSON.stringify(store.ReplaysDocument()));
    store.RemoveReplay(saved.id);
    assert.equal(store.Replays().length, 1);
    const result = store.ImportReplays({
        ...exported,
        replays: [...exported.replays, { name: 'broken' }],
    });
    assert.deepEqual([result.added, result.replaced, result.problems.length], [1, 1, 1]);
    assert.equal(store.Replays().length, 2);
    assert.equal(store.ImportReplays({ nothing: true }), null);

    const text = store.ReplayAsText(store.Replays().find((record) => record.name === 'uno'));
    assert.ok(text.includes('Replay uno'));
    assert.ok(text.includes('a note'));
    assert.deepEqual(JSON.parse(text.slice(text.indexOf('{'))).commands, [END_TURN]);
    assert.equal(new Set(store.Replays().map((record) => record.id)).size, 2);
});

test('a debug action is recorded as a command and replays to the same event stream', () =>
{
    const screen = {
        Mounted: () => true,
        Ready: () => true,
        Prepare: () => undefined,
        Settle: () => undefined,
        Abort: () => undefined,
    };
    const original = FakeWindow();
    InstallStudioDebugBridge(original.win, new URLSearchParams());
    const first = SeededFight();
    RegisterCombatScreen(first, screen);
    const enemyId = first.enemies[FIRST].id;
    SendToGame(original, protocol.act.toGame.run, {
        requestId: 1,
        action: 'setHp',
        args: {
            targetId: enemyId,
            value: 4,
        },
    });
    SendToGame(original, protocol.act.toGame.run, {
        requestId: 2,
        action: 'discardCard',
        args: { cardInstanceId: first.piles.hand[FIRST].instanceId },
    });
    dispatch(first, END_TURN);
    UnregisterCombatScreen(first);
    SetDispatchObserver(null);
    const recorded = collected(original);
    assert.deepEqual(
        recorded.map((command) => command.intent.type),
        ['debugAction', 'debugAction', 'endTurn'],
    );
    const result = original.posted.find((message) => message.kind === protocol.act.toStudio.result);
    assert.equal(result.payload.ok, true);
    assert.equal(result.payload.revert.action, 'setHp');

    const replayed = FakeWindow();
    InstallStudioDebugBridge(replayed.win, new URLSearchParams());
    const second = SeededFight();
    RegisterCombatScreen(second, screen);
    SendToGame(replayed, watch.toGame.replay, { commands: recorded.map((c) => c.intent) });
    const again = collected(replayed);
    UnregisterCombatScreen(second);
    assert.deepEqual(again.map((c) => c.digest), recorded.map((c) => c.digest));
    assert.equal(second.enemies[FIRST].hp, first.enemies[FIRST].hp);
});

test('a replay applies a live edit at its place between commands, the same way every time', () =>
{
    const screen = {
        Mounted: () => true,
        Ready: () => true,
        Prepare: () => undefined,
        Settle: () => undefined,
        Abort: () => undefined,
    };
    const run = () =>
    {
        const fake = FakeWindow();
        InstallStudioDebugBridge(fake.win, new URLSearchParams());
        const combat = SeededFight();
        RegisterCombatScreen(combat, screen);
        const enemyId = combat.enemies[FIRST].id;
        SendToGame(fake, watch.toGame.replay, {
            commands: [
                {
                    type: 'playCard',
                    cardInstanceId: combat.piles.hand[FIRST].instanceId,
                    targetId: enemyId,
                },
                {
                    patch: [
                        {
                            kind: protocol.patch.kinds.live,
                            path: `${enemyId}.hp`,
                            value: 3,
                        },
                    ],
                },
                END_TURN,
            ],
        });
        const commands = collected(fake);
        const hp = combat.enemies[FIRST].hp;
        UnregisterCombatScreen(combat);
        return {
            kinds: commands.map((command) => command.intent.type),
            digests: commands.map((command) => command.digest),
            hp,
        };
    };
    const first = run();
    assert.deepEqual(first.kinds, ['playCard', 'endTurn'], 'a patch is not a command');
    assert.deepEqual(run(), first);
});

test('a debug action with a bad name or number is answered with a refusal, not thrown', () =>
{
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    RegisterCombatScreen(combat, {
        Mounted: () => true,
        Ready: () => true,
        Prepare: () => undefined,
        Settle: () => undefined,
        Abort: () => undefined,
    });
    SendToGame(fake, protocol.act.toGame.run, {
        requestId: 1,
        action: 'constructor',
        args: {},
    });
    SendToGame(fake, protocol.act.toGame.run, {
        requestId: 2,
        action: 'setHp',
        args: {
            targetId: combat.enemies[FIRST].id,
            value: 1.5,
        },
    });
    UnregisterCombatScreen(combat);
    const results = fake.posted
        .filter((message) => message.kind === protocol.act.toStudio.result)
        .map((message) => message.payload);
    assert.deepEqual(results.map((result) => result.ok), [false, false]);
    assert.match(results[0].message, /Unknown debug action/);
});

test('a replay added before the store is read gets an id no stored replay has', async () =>
{
    const stored = new Map();
    globalThis.location = {
        hostname: 'localhost',
        pathname: '/tools/score-studio/',
    };
    globalThis.localStorage = {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => stored.set(key, value),
    };
    const url = '../tools/score-studio/studio/playDebug/replayStore.js';
    const first = await import(`${url}?seed`);
    first.AddReplay(sampleReplay('one'));
    first.AddReplay(sampleReplay('two'));
    const reloaded = await import(`${url}?reload`);
    const added = reloaded.AddReplay(sampleReplay('three'));
    const ids = reloaded.Replays().map((record) => record.id);
    assert.equal(new Set(ids).size, ids.length, 'every id is unique');
    reloaded.UpdateReplay(added.id, { name: 'renamed' });
    assert.deepEqual(reloaded.Replays().map((record) => record.name), ['one', 'two', 'renamed']);
    reloaded.RemoveReplay(added.id);
    assert.deepEqual(reloaded.Replays().map((record) => record.name), ['one', 'two']);
});

test('a recording keeps an ungated rules switch but not a prediction, and a step skips it', () =>
{
    const collector = CreateCollector();
    const feed = (intent, seq) => collector.Feed('command', {
        seq,
        intent,
        housekeeping: true,
    });
    feed({ type: 'predictIntent' }, 1);
    feed({
        type: 'setReactions',
        enabled: false,
    }, 2);
    collector.Feed('command', {
        seq: 3,
        intent: END_TURN,
    });
    assert.deepEqual(collector.Commands().map((command) => command.intent.type), [
        'setReactions',
        'endTurn',
    ]);
    assert.equal(IsGatedIntent(END_TURN), true);
    assert.equal(IsGatedIntent({ type: 'setReactions' }), false);
});
