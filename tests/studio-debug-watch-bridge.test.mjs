import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { FakeWindow, SeededFight, SendToGame } from './helpers/studioDebugFake.mjs';
import { dispatch } from '../src/engine/combat.js';
import registry from '../src/engine/debugActions.json' with { type: 'json' };
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

const { watch } = protocol;
const FIRST = 0;
const CHOSEN_SEED = 'chosen-seed';

function kindsOf(fake)
{
    return fake.posted.map((message) => message.kind);
}

test.afterEach(() => SetDispatchObserver(null));

test('a fight showing posts its seed and its first snapshot, after ready', () =>
{
    const fake = FakeWindow();
    const params = new URLSearchParams({ [watch.fight.seedParam]: CHOSEN_SEED });
    InstallStudioDebugBridge(fake.win, params);
    const combat = SeededFight();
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
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    RegisterCombatScreen(combat, {});
    assert.equal(fake.posted[1].payload.seed, watch.fight.defaultSeed);
    UnregisterCombatScreen(combat);
});

test('every command is followed by a snapshot of the new state', () =>
{
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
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
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    RegisterCombatScreen(combat, {});
    const before = fake.posted.length;
    SendToGame(fake, watch.toGame.snapshot);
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
    const original = FakeWindow();
    InstallStudioDebugBridge(original.win, new URLSearchParams());
    const first = SeededFight();
    RegisterCombatScreen(first, {});
    const commands = playHand(first, 2);
    commands.forEach((intent) => dispatch(first, intent));
    SetDispatchObserver(null);

    const replayed = FakeWindow();
    const gate = InstallStudioDebugBridge(replayed.win, new URLSearchParams());
    const second = SeededFight();
    const calls = fakeScreen(second);
    SendToGame(replayed, watch.toGame.replay, { commands });

    assert.deepEqual(calls, ['playCard', 'settled', 'playCard', 'settled']);
    assert.equal(gate.Snapshot().mode, protocol.modes.paused);
    assert.deepEqual(eventTypes(replayed), eventTypes(original));
    const done = replayed.posted.find((message) => message.kind === watch.toStudio.replayDone);
    assert.equal(done.payload.played, commands.length);
    assert.equal(
        JSON.stringify(
            replayed.posted.filter((m) => m.kind === watch.toStudio.snapshot).at(-1)
                .payload.state,
        ),
        JSON.stringify(
            original.posted.filter((m) => m.kind === watch.toStudio.snapshot).at(-1)
                .payload.state,
        ),
    );
    UnregisterCombatScreen(second);
});

test('an empty replay still pauses and reports done', () =>
{
    const fake = FakeWindow();
    const gate = InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    fakeScreen(combat);
    SendToGame(fake, watch.toGame.replay, { commands: [] });
    assert.equal(gate.Snapshot().mode, protocol.modes.paused);
    assert.equal(fake.posted.at(-1).kind, watch.toStudio.replayDone);
    UnregisterCombatScreen(combat);
});

test('a replay before any fight shows does nothing', () =>
{
    const fake = FakeWindow();
    const gate = InstallStudioDebugBridge(fake.win, new URLSearchParams());
    SendToGame(fake, watch.toGame.replay, { commands: [{ type: 'endTurn' }] });
    assert.equal(gate.Snapshot().mode, protocol.modes.running);
});

test('the release retry budget is per command, so a long replay plays to the end', () =>
{
    const commandCount = 4;
    const pollsPerCommand = 100;
    const fake = FakeWindow();
    const timers = [];
    fake.win.setTimeout = (callback) => timers.push(callback);
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    let polls = 0;
    const calls = [];
    RegisterCombatScreen(combat, {
        Mounted: () => true,
        Ready: () =>
        {
            polls += 1;
            return polls % pollsPerCommand === 0;
        },
        Prepare: (intent) => calls.push(intent.type),
        Settle: () => calls.push('settled'),
        Abort: () => calls.push('aborted'),
    });
    const commands = playHand(combat, commandCount);
    SendToGame(fake, watch.toGame.replay, { commands });
    while (timers.length > FIRST)
    {
        timers.shift()();
    }
    assert.equal(calls.filter((call) => call === 'playCard').length, commandCount);
    const done = fake.posted.find((message) => message.kind === watch.toStudio.replayDone);
    assert.equal(done?.payload.played, commandCount);
    UnregisterCombatScreen(combat);
});

test('a replay plays a recorded ungated rules switch in order, before the command after it', () =>
{
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    combat.reactionRulesVersion = 1;
    const calls = [];
    RegisterCombatScreen(combat, {
        Mounted: () => true,
        Ready: () => true,
        Prepare: (intent) => calls.push(intent.type),
        Settle: () => calls.push('settled'),
        Abort: () => calls.push('aborted'),
    });
    const commands = [
        {
            type: 'setReactions',
            enabled: false,
        },
        {
            type: 'endTurn',
        },
    ];
    SendToGame(fake, watch.toGame.replay, { commands });
    assert.equal(combat.player.reactionsEnabled, false, 'the switch was played');
    assert.deepEqual(calls, ['endTurn', 'settled'], 'only the stepped command animates');
    const done = fake.posted.find((message) => message.kind === watch.toStudio.replayDone);
    assert.equal(done?.payload.played, commands.length);
    UnregisterCombatScreen(combat);
});

test(
    'a checkpoint index counts the same commands the recording counts, a rules switch '
        + 'included',
    () =>
    {
        const fake = FakeWindow();
        const restored = [];
        const builders = {
            restoreFight: () =>
            {
                restored.push(true);
                return SeededFight();
            },
            resumeFromSnapshot: () => undefined,
        };
        InstallStudioDebugBridge(fake.win, new URLSearchParams(), builders);
        SendToGame(fake, protocol.toGame.hello, { [protocol.helloFields.checkpoints]: 1 });
        const combat = SeededFight();
        combat.reactionRulesVersion = 1;
        RegisterCombatScreen(combat, {});
        dispatch(combat, {
            type: 'setReactions',
            enabled: false,
        });
        dispatch(combat, { type: 'endTurn' });
        dispatch(combat, { type: 'endTurn' });
        const recorded = 3;
        SendToGame(fake, protocol.rewind.toGame.restore, {
            target: recorded,
            index: recorded,
        });
        const none = fake.posted.find((message) => message.kind === protocol.rewind.toStudio.none);
        assert.equal(none, undefined, 'the checkpoint at the recorded count exists');
        assert.equal(restored.length, 1);
        UnregisterCombatScreen(combat);
    },
);

test(
    'a queued debug action takes its revert from the fight when it runs, not when it was '
        + 'queued',
    () =>
    {
        const startHp = 20;
        const setTo = 10;
        const fake = FakeWindow();
        const timers = [];
        fake.win.setTimeout = (callback) => timers.push(callback);
        InstallStudioDebugBridge(fake.win, new URLSearchParams());
        const combat = SeededFight();
        combat.player.hp = startHp;
        let ready = false;
        RegisterCombatScreen(combat, {
            Mounted: () => true,
            Ready: () => ready,
            Prepare: () =>
            {},
            Settle: () =>
            {},
            Abort: () =>
            {},
        });
        SendToGame(fake, protocol.act.toGame.run, {
            requestId: 'heal',
            action: 'healPlayer',
            args: {},
        });
        SendToGame(fake, protocol.act.toGame.run, {
            requestId: 'set',
            action: 'setHp',
            args: {
                targetId: combat.player.id,
                value: setTo,
            },
        });
        ready = true;
        while (timers.length > FIRST)
        {
            timers.shift()();
        }
        const results = fake.posted.filter((message) =>
            message.kind === protocol.act.toStudio.result
        );
        const setResult = results.find((message) => message.payload.requestId === 'set').payload;
        assert.equal(combat.player.hp, setTo, 'both actions ran, in order');
        assert.equal(
            setResult.revert.args.value,
            combat.player.maxHp,
            'it restores what the heal left',
        );
        UnregisterCombatScreen(combat);
    },
);

const SET_HP_ACTION = 'setHp';
const REPLAYED_HP = 10;

test('a replayed debug action reports its result and its way back, at its command count', () =>
{
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    const calls = fakeScreen(combat);
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp;
    const setHp = {
        type: registry.intentType,
        action: SET_HP_ACTION,
        args: {
            targetId: enemy.id,
            value: REPLAYED_HP,
        },
    };
    SendToGame(fake, watch.toGame.replay, { commands: [setHp] });
    assert.ok(calls.length > 0);
    const result = fake.posted.find((message) => message.kind === protocol.act.toStudio.result);
    assert.equal(result.payload.replayed, true);
    assert.equal(result.payload.ok, true);
    assert.equal(result.payload.action, SET_HP_ACTION);
    assert.equal(result.payload.at, 1, 'the count after the action');
    assert.equal(result.payload.sequence, 1, 'the first apply in the fight');
    assert.equal(enemy.hp, REPLAYED_HP);
    assert.ok(result.payload.revert, 'its way back was worked out before it ran');
    assert.equal(result.payload.revert.args.value, before, 'the way back restores the HP it had');
    UnregisterCombatScreen(combat);
});
