// A live edit sent while the screen is busy applies after the plays queued ahead of it; the game
// reports that command count and the journal records it, so a replay applies the edit there.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { CreatePatcher } from '../src/dev/studioDebugPatch.js';

const { toGame, toStudio } = protocol.patch;
const NO_CHANGES = [];
const REQUEST = 'r1';
const SENT_AT = 0;
const PLAYS_AHEAD = 2;
const FIRST_ENEMY = 0;
const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;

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

test('a deferred patch reports the command count it applied at, after the queued plays', () =>
{
    const timers = [];
    const posted = [];
    const fight = seededFight();
    let busy = true;
    let commands = SENT_AT;
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => timers.push(run) },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => !busy }),
        builders: {},
        commandCount: () => commands,
    });
    patcher.handlers[toGame.apply]({
        requestId: REQUEST,
        changes: NO_CHANGES,
    });
    assert.equal(posted.length, 0, 'nothing applies while the screen is busy');
    commands += PLAYS_AHEAD;
    busy = false;
    timers.shift()();
    const [kind, payload] = posted[0];
    assert.equal(kind, toStudio.result);
    assert.equal(payload.at, PLAYS_AHEAD);
});

test('results carry the apply order and the index of each change that failed', () =>
{
    const timers = [];
    const posted = [];
    const fight = seededFight();
    let busy = true;
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => timers.push(run) },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => !busy }),
        builders: {},
    });
    const live = (path, value) => ({
        kind: protocol.patch.kinds.live,
        path,
        value,
    });
    patcher.handlers[toGame.apply]({
        requestId: 'deferred',
        changes: [live('e1.hp', 1)],
    });
    busy = false;
    patcher.handlers[toGame.apply]({
        requestId: 'now',
        changes: [
            live('e1.hp', 2),
            live('nobody.hp', 3),
        ],
    });
    timers.shift()();
    const [now, deferred] = posted.map(([, payload]) => payload);
    assert.deepEqual([now.requestId, deferred.requestId], ['now', 'deferred']);
    assert.deepEqual([now.sequence, deferred.sequence], [1, 2], 'the later apply counts later');
    assert.deepEqual(now.failed.map((failure) => failure.index), [1]);
});

test('a deferred patch is refused when the fight it was made in has been replaced', () =>
{
    const timers = [];
    const posted = [];
    const original = seededFight();
    let fight = original;
    const hpBefore = original.enemies[FIRST_ENEMY].hp;
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => timers.push(run) },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => fight !== original }),
        builders: {},
    });
    patcher.handlers[toGame.apply]({
        requestId: REQUEST,
        changes: [{
            kind: protocol.patch.kinds.live,
            path: 'e1.hp',
            value: 1,
        }],
    });
    fight = seededFight();
    timers.shift()();
    const [, payload] = posted[0];
    assert.equal(payload.failed[0].reason, protocol.patch.reasons.replaced);
    assert.equal(payload.applied, 0);
    assert.equal(fight.enemies[FIRST_ENEMY].hp, hpBefore, 'the new fight is untouched');
});

test('replayed patches take apply numbers, so a send after them sorts after them', () =>
{
    const posted = [];
    const fight = seededFight();
    const patcher = CreatePatcher({
        win: { setTimeout: () => null },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => true }),
        builders: {},
    });
    const live = (value) => ({
        kind: protocol.patch.kinds.live,
        path: 'e1.hp',
        value,
    });
    patcher.Apply([live(1)]);
    patcher.Apply([live(2)]);
    patcher.handlers[toGame.apply]({
        requestId: REQUEST,
        changes: [live(3)],
    });
    assert.equal(posted[0][1].sequence, 3, 'the send counts after the two replayed applies');
});

test('a request Studio cancelled is refused when the screen frees up, and applies nothing', () =>
{
    const timers = [];
    const posted = [];
    const fight = seededFight();
    let busy = true;
    const hpBefore = fight.enemies[FIRST_ENEMY].hp;
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => timers.push(run) },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => !busy }),
        builders: {},
    });
    patcher.handlers[toGame.apply]({
        requestId: REQUEST,
        changes: [{
            kind: protocol.patch.kinds.live,
            path: 'e1.hp',
            value: 1,
        }],
    });
    patcher.handlers[toGame.cancel]({ requestIds: [REQUEST] });
    busy = false;
    timers.shift()();
    const [, result] = posted[0];
    assert.equal(result.failed[0].reason, protocol.patch.reasons.replaced);
    assert.equal(fight.enemies[FIRST_ENEMY].hp, hpBefore, 'nothing applied');
});

test('the answer carries the value each change replaced, read when it applied', () =>
{
    const timers = [];
    const posted = [];
    const fight = seededFight();
    let busy = true;
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => timers.push(run) },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => fight,
        screenOf: () => ({ Ready: () => !busy }),
        builders: {},
    });
    const target = fight.enemies[FIRST_ENEMY];
    patcher.handlers[toGame.apply]({
        requestId: REQUEST,
        changes: [{
            kind: protocol.patch.kinds.live,
            path: `${target.id}.hp`,
            value: 1,
            before: target.hp,
        }],
    });
    const changedMeanwhile = target.hp - 1;
    target.hp = changedMeanwhile;
    busy = false;
    timers.shift()();
    assert.deepEqual(posted[0][1].befores, [changedMeanwhile], 'the game read it when it applied');
});

test('a refused edit takes no apply number, so a replay numbers the journal alike', () =>
{
    const posted = [];
    const fight = seededFight();
    const patcher = CreatePatcher({
        win: { setTimeout: () => null },
        post: (kind, payload) => posted.push(payload),
        combat: () => fight,
        screenOf: () => ({ Ready: () => true }),
        builders: {},
    });
    const live = (path, value) => ({
        kind: protocol.patch.kinds.live,
        path,
        value,
    });
    const send = (requestId, change) => patcher.handlers[toGame.apply]({
        requestId,
        changes: [change],
    });
    send('refused-1', live('nobody.hp', 1));
    send('refused-2', live('nobody.hp', 2));
    send('b', live('e1.hp', 3));
    send('c', live('e1.hp', 4));
    const original = posted.map((payload) => payload.sequence);
    assert.deepEqual(original, [null, null, 1, 2], 'only applied edits are numbered');
    const replay = CreatePatcher({
        win: { setTimeout: () => null },
        post: (kind, payload) => posted.push(payload),
        combat: () => fight,
        screenOf: () => ({ Ready: () => true }),
        builders: {},
    });
    replay.Apply([live('e1.hp', 3)]);
    replay.Apply([live('e1.hp', 4)]);
    replay.handlers[toGame.apply]({
        requestId: 'after-adopt',
        changes: [live('e1.hp', 5)],
    });
    assert.equal(posted.at(-1).sequence, 3, 'the post-adopt send sorts after the adopted C');
});
