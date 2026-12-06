import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import {
    RegisterCombatScreen,
    SetDispatchObserver,
    UnregisterCombatScreen,
} from '../src/engine/dispatchObserver.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const END_TURN = { type: 'endTurn' };
const REFUSAL_MESSAGE = 'Refused by the observer';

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

function playFirstCardThenEndTurn(combat)
{
    const card = combat.piles.hand[0];
    const play = {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        targetId: combat.enemies[0].id,
    };
    return [
        dispatch(combat, play),
        dispatch(combat, END_TURN),
    ];
}

function fightOutcome(combat, results)
{
    return JSON.stringify({
        events: results.map((result) => result.events),
        eventLog: combat.eventLog,
        snapshot: serializeCombatSnapshot(combat),
    });
}

test.afterEach(() => SetDispatchObserver(null));

test('a watching observer leaves a seeded fight byte-identical', () =>
{
    const plain = seededFight();
    const plainOutcome = fightOutcome(plain, playFirstCardThenEndTurn(plain));
    const seen = [];
    SetDispatchObserver({
        Before: (combat, intent) => seen.push(['before', intent.type]),
        After: (combat, intent, result) => seen.push(['after', intent.type, result.events.length]),
    });
    const watched = seededFight();
    const watchedOutcome = fightOutcome(watched, playFirstCardThenEndTurn(watched));
    assert.equal(watchedOutcome, plainOutcome);
    assert.deepEqual(
        seen.map(([phase, type]) => `${phase}:${type}`),
        [
            'before:playCard',
            'after:playCard',
            'before:endTurn',
            'after:endTurn',
        ],
    );
});

test('a refused command changes nothing and the next one still runs', () =>
{
    const untouched = seededFight();
    const before = JSON.stringify(serializeCombatSnapshot(untouched));
    SetDispatchObserver({ Before: () => new Error(REFUSAL_MESSAGE) });
    assert.throws(() => dispatch(untouched, END_TURN), { message: REFUSAL_MESSAGE });
    assert.equal(JSON.stringify(serializeCombatSnapshot(untouched)), before);
    SetDispatchObserver(null);
    assert.ok(dispatch(untouched, END_TURN).events.length > 0);
});

test('a faulty observer never breaks the fight', () =>
{
    SetDispatchObserver({
        Before: () =>
        {
            throw new Error('observer bug');
        },
        After: () =>
        {
            throw new Error('observer bug');
        },
    });
    const combat = seededFight();
    assert.ok(dispatch(combat, END_TURN).events.length > 0);
});

test('an observer is told when a fight screen shows, even one that showed first', () =>
{
    const told = [];
    const screen = {};
    const combat = seededFight();
    RegisterCombatScreen(combat, screen);
    SetDispatchObserver({ ScreenReady: (shown) => told.push(shown) });
    assert.deepEqual(told, [combat]);
    const later = seededFight();
    RegisterCombatScreen(later, screen);
    assert.deepEqual(told, [combat, later]);
    UnregisterCombatScreen(later);
    UnregisterCombatScreen(combat);
    SetDispatchObserver({ ScreenReady: (shown) => told.push(shown) });
    assert.equal(told.length, 2);
});

test('a faulty ScreenReady never breaks the screen', () =>
{
    SetDispatchObserver({
        ScreenReady: () =>
        {
            throw new Error('observer bug');
        },
    });
    const combat = seededFight();
    RegisterCombatScreen(combat, {});
    UnregisterCombatScreen(combat);
});
