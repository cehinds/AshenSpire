// Step back by replay: every rewound point replays to the events the original fight had up to it,
// playing forward again gives the original digests, and a rewind keeps the live edits made before
// its point and drops the ones made after. A fake game window stands in for the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { InstallStudioDebugBridge } from '../src/dev/studioDebugBridge.js';
import { FakeWindow, SeededFight, SendToGame } from './helpers/studioDebugFake.mjs';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';
import { dispatch } from '../src/engine/combat.js';
import { restoreCombatSnapshot, serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { CreateCollector } from '../tools/score-studio/studio/playDebug/replayCollector.js';
import { ReplaySteps } from '../tools/score-studio/studio/playDebug/replayStream.js';
import {
    LivePaths,
    RewindJournal,
    StatePatchAt,
    StepBackBlockedByKeep,
} from '../tools/score-studio/studio/playDebug/liveEditModel.js';

const { watch, patch } = protocol;
const FIRST = 0;
const LOW_HP = 3;
const SCREEN = {
    Mounted: () => true,
    Ready: () => true,
    Prepare: () => undefined,
    Settle: () => undefined,
    Abort: () => undefined,
};

function recordedCommands(fake)
{
    const collector = CreateCollector();
    fake.posted.forEach((message) => collector.Feed(message.kind, message.payload));
    return collector.Commands();
}

// The fight the test records: a play, a debug action, a play, and the end of the turn.
function plan(combat)
{
    const [first, second] = combat.piles.hand;
    const enemyId = combat.enemies[FIRST].id;
    return {
        commands: [
            {
                type: 'playCard',
                cardInstanceId: first.instanceId,
                targetId: enemyId,
            },
            {
                type: 'debugAction',
                action: 'setHp',
                args: {
                    targetId: enemyId,
                    value: LOW_HP,
                },
            },
            {
                type: 'debugAction',
                action: 'discardCard',
                args: { cardInstanceId: second.instanceId },
            },
            { type: 'endTurn' },
        ],
        patches: [
            {
                at: 1,
                changes: [
                    {
                        kind: patch.kinds.live,
                        path: `${enemyId}.block`,
                        value: 7,
                    },
                ],
            },
        ],
    };
}

// Plays the first `count` steps of the plan on a fresh seeded fight; returns what the game
// reported.
function replayOnFreshFight(count)
{
    const fake = FakeWindow();
    InstallStudioDebugBridge(fake.win, new URLSearchParams());
    const combat = SeededFight();
    RegisterCombatScreen(combat, SCREEN);
    const record = plan(combat);
    SendToGame(fake, watch.toGame.replay, { commands: ReplaySteps(record, count) });
    const commands = recordedCommands(fake);
    UnregisterCombatScreen(combat);
    SetDispatchObserver(null);
    return {
        digests: commands.map((command) => command.digest),
        kinds: commands.map((command) => command.intent.type),
        record,
    };
}

test('stepping back N times then replaying forward gives the original digests', () =>
{
    const original = replayOnFreshFight(plan(SeededFight()).commands.length);
    assert.equal(original.digests.length, original.record.commands.length);
    for (let count = original.record.commands.length - 1; count >= 0; count -= 1)
    {
        const stepped = replayOnFreshFight(count);
        assert.deepEqual(
            stepped.digests,
            original.digests.slice(FIRST, count),
            `after stepping back to ${count} commands`,
        );
    }
    const forward = replayOnFreshFight(original.record.commands.length);
    assert.deepEqual(forward.digests, original.digests);
});

test('stepping back past a debug action leaves its command out and the others as they were', () =>
{
    const original = replayOnFreshFight(plan(SeededFight()).commands.length);
    const past = replayOnFreshFight(1);
    assert.deepEqual(past.kinds, ['playCard']);
    assert.equal(original.kinds[1], 'debugAction');
    assert.deepEqual(past.digests, original.digests.slice(FIRST, 1));
});

test('a live edit sits between the commands it was made between', () =>
{
    const steps = ReplaySteps(plan(SeededFight()), 3);
    assert.deepEqual(
        steps.map((step) => (step.patch
            ? 'patch'
            : step.type)
        ),
        ['playCard', 'patch', 'debugAction', 'debugAction'],
    );
    const stepsBefore = ReplaySteps(plan(SeededFight()), 1);
    assert.deepEqual(
        stepsBefore.map((step) => (step.patch
            ? 'patch'
            : step.type)
        ),
        ['playCard', 'patch'],
        'an edit made after the first command is kept at its point',
    );
    const none = ReplaySteps(plan(SeededFight()), 0);
    assert.deepEqual(none, [], 'no command and no edit before it');
});

test('a rewind drops the edits made after its point and keeps the ones before it, in order', () =>
{
    const journal = [
        {
            at: 0,
            changes: [{ kind: patch.kinds.record, record: 'card', id: 'a', value: { v: 1 } }],
        },
        {
            at: 2,
            changes: [{ kind: patch.kinds.record, record: 'card', id: 'a', value: { v: 2 } }],
        },
        {
            at: 3,
            changes: [{ kind: patch.kinds.live, path: 'e1.hp', value: 4 }],
        },
        {
            at: 5,
            changes: [{ kind: patch.kinds.record, record: 'card', id: 'b', value: { v: 9 } }],
        },
    ];
    const atTwo = RewindJournal(journal, 2, patch.kinds.record);
    assert.deepEqual(atTwo.kept.map((entry) => entry.at), [0, 2]);
    assert.deepEqual(
        [...atTwo.records],
        [['card:a', { v: 2 }]],
        'the last edit before the point wins',
    );
    const atOne = RewindJournal(journal, 1, patch.kinds.record);
    assert.deepEqual([...atOne.records], [['card:a', { v: 1 }]]);
    const atZero = RewindJournal(journal, 0, patch.kinds.record);
    assert.deepEqual(atZero.kept.map((entry) => entry.at), [0]);
    const atFour = RewindJournal(journal, 4, patch.kinds.record);
    assert.deepEqual([...LivePaths(atFour.kept, patch.kinds.live)], ['e1.hp']);
    assert.deepEqual([...LivePaths(atTwo.kept, patch.kinds.live)], [], 'the live value came after');
    assert.equal(
        atFour.records.has('card:b'),
        false,
        'a card edited only later is back to its baseline',
    );
});

test('step back is refused past the command count of the last Keep, and allowed up to it', () =>
{
    const keptAt = 5;
    assert.equal(StepBackBlockedByKeep(7, keptAt), false, 'from 7 to 6');
    assert.equal(StepBackBlockedByKeep(6, keptAt), false, 'from 6 to 5, the Keep point itself');
    assert.equal(StepBackBlockedByKeep(5, keptAt), true, 'from 5 to 4, before the Keep');
    assert.equal(StepBackBlockedByKeep(3, keptAt), true);
    assert.equal(StepBackBlockedByKeep(1, 0), false, 'with no Keep every step is allowed');
});

test('the reason for a refused step back has words', async () =>
{
    const words = (await import('../tools/score-studio/studioText/workspaceHosted.json', {
        with: { type: 'json' },
    })).default;
    assert.ok(words.rewind.button.off.beforeKeep.includes('Keep'));
});

test(
    'replay steps from a checkpoint start at its command and keep the edit made at that '
        + 'point',
    () =>
    {
        const record = {
            commands: [{ type: 'a' }, { type: 'b' }, { type: 'c' }],
            patches: [
                { at: 1, changes: ['one'] },
                { at: 2, changes: ['two'] },
            ],
        };
        const kinds = (steps) => steps.map((step) => (step.patch
            ? step.patch[FIRST]
            : step.type)
        );
        assert.deepEqual(kinds(ReplaySteps(record, 3, 1)), ['one', 'b', 'two', 'c']);
        assert.deepEqual(kinds(ReplaySteps(record, 3, 2)), ['two', 'c']);
        assert.deepEqual(kinds(ReplaySteps(record, 2, 2)), ['two'], 'nothing to play but the edit');
    },
);

test(
    'the state patch puts every edited record at its value after the checkpoint, else its '
        + 'baseline',
    () =>
    {
        const journal = [
            { at: 0, changes: [{ kind: 'record', record: 'card', id: 'a', value: { v: 1 } }] },
            { at: 4, changes: [{ kind: 'record', record: 'card', id: 'a', value: { v: 2 } }] },
            { at: 7, changes: [{ kind: 'record', record: 'card', id: 'b', value: { v: 9 } }] },
        ];
        const baseline = (kind, id) => ({ base: id });
        const at5 = StatePatchAt(journal, 5, 'record', baseline);
        assert.deepEqual(at5.map((change) => [change.id, change.value]), [
            ['a', { v: 2 }],
            ['b', { base: 'b' }],
        ], 'a came to 2 by then; b was edited only later, so it is at its baseline');
        const at3 = StatePatchAt(journal, 3, 'record', baseline);
        assert.deepEqual(at3.find((change) => change.id === 'a').value, { v: 1 });
        assert.deepEqual(StatePatchAt([], 3, 'record', baseline), []);
    },
);

test(
    'the game restores a checkpoint, plays the commands after it and mounts the fight at the '
        + 'target',
    () =>
    {
        const fake = FakeWindow();
        const reference = SeededFight();
        const mounted = [];
        InstallStudioDebugBridge(fake.win, new URLSearchParams(), {
            restoreFight: (snapshot) => restoreCombatSnapshot({
                registries: reference.registries,
                rng: reference.rng,
                snapshot,
                trustedProfile: true,
            }),
            resumeFromSnapshot: (snapshot, combat) =>
            {
                mounted.push(combat);
                RegisterCombatScreen(combat, SCREEN);
            },
        });
        SendToGame(fake, protocol.toGame.hello, {
            badgeText: '',
            checkpointEvery: 2,
        });
        const first = SeededFight();
        RegisterCombatScreen(first, SCREEN);
        const enemyId = first.enemies[FIRST].id;
        const commands = [8, 7, 6, 5].map((value) => (
            {
                type: 'debugAction',
                action: 'setHp',
                args: {
                    targetId: enemyId,
                    value,
                },
            }
        ));
        const afterThree = [];
        commands.forEach((command, at) =>
        {
            dispatch(first, command);
            if (at === 2)
            {
                afterThree.push(JSON.stringify(serializeCombatSnapshot(first)));
            }
        });
        SendToGame(fake, protocol.rewind.toGame.restore, {
            target: 3,
            index: 2,
            steps: [commands[2]],
        });
        const reply = fake.posted.find((message) =>
            message.kind === protocol.rewind.toStudio.restored
        );
        assert.ok(reply, 'the fight was mounted');
        assert.equal(reply.payload.index, 3);
        assert.equal(JSON.stringify(serializeCombatSnapshot(mounted[FIRST])), afterThree[FIRST]);
        SendToGame(fake, protocol.rewind.toGame.restore, {
            target: 3,
            index: 1,
            steps: [],
        });
        assert.ok(
            fake.posted.some((message) => message.kind === protocol.rewind.toStudio.none),
            'a point with no checkpoint is answered with none, so Studio reloads',
        );
        UnregisterCombatScreen(mounted[FIRST]);
        UnregisterCombatScreen(first);
        SetDispatchObserver(null);
    },
);

function fightWithRewindWindow(fake, reference, mounted)
{
    InstallStudioDebugBridge(fake.win, new URLSearchParams(), {
        restoreFight: (snapshot) => restoreCombatSnapshot({
            registries: reference.registries,
            rng: reference.rng,
            snapshot,
            trustedProfile: true,
        }),
        resumeFromSnapshot: (snapshot, combat) =>
        {
            mounted.push(combat);
            RegisterCombatScreen(combat, SCREEN);
        },
    });
    SendToGame(fake, protocol.toGame.hello, {
        badgeText: '',
        checkpointEvery: 2,
    });
}

test('a rewound fight rolls the same dice: end turns and draws replay byte for byte', () =>
{
    const fake = FakeWindow();
    const mounted = [];
    fightWithRewindWindow(fake, SeededFight(), mounted);
    const first = SeededFight();
    RegisterCombatScreen(first, SCREEN);
    // Two end turns, each answered by declining the reaction the enemy's attack opens.
    const commands = [];
    const afterEach = [];
    const play = (command) =>
    {
        dispatch(first, command);
        commands.push(command);
        afterEach.push({
            snapshot: JSON.stringify(serializeCombatSnapshot(first)),
            counters: JSON.stringify(first.rng.getCounters()),
        });
    };
    const declinePending = () => play({
        type: 'chooseReaction',
        offerId: first.pendingReaction.id,
        optionId: null,
    });
    play({ type: 'endTurn' });
    declinePending();
    play({ type: 'endTurn' });
    declinePending();
    const target = 3;
    SendToGame(fake, protocol.rewind.toGame.restore, {
        target,
        index: 2,
        steps: [commands[2]],
    });
    const [rewound] = mounted;
    assert.ok(rewound, 'the fight was mounted');
    const original = afterEach[target - 1];
    assert.equal(JSON.stringify(serializeCombatSnapshot(rewound)), original.snapshot);
    assert.equal(JSON.stringify(rewound.rng.getCounters()), original.counters);
    UnregisterCombatScreen(rewound);
    UnregisterCombatScreen(first);
    SetDispatchObserver(null);
});
