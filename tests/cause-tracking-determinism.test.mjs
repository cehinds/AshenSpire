import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { dispatch } from '../src/engine/combat.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import {
    CauseChain,
    CauseIdOf,
    EnableCauseTracking,
} from '../src/engine/causeTracking.js';
import { fixture, fixtureRegistries, startFight } from './helpers/cause-tracking-fight.mjs';

const PLAYER_CLASS = 'reaver';
const ENCOUNTER_STRIDE = 5;
const DECK_REAL_CARDS = 8;
const TURNS = 4;
const SEEDS = [3, 17];
const FIRST_ENEMY_ID = 'e1';
const FIXTURE_DECK_IDS = [fixture.onPlayId, fixture.onBlockId, fixture.onDamageId];

const encounters = contentBundle.enemies
    .filter((_, index) => index % ENCOUNTER_STRIDE === 0)
    .map((enemy) => enemy.id);
const realDeckIds = contentBundle.cards
    .filter((card) => card.class === PLAYER_CLASS)
    .slice(0, DECK_REAL_CARDS)
    .map((card) => card.id);

function attempt(combat, intent, transcript)
{
    try
    {
        transcript.events.push(dispatch(combat, intent).events);
    }
    catch (error)
    {
        transcript.errors.push(error.message);
    }
}

function playHand(combat, transcript)
{
    for (const card of [...combat.piles.hand])
    {
        if (combat.result)
        {
            return;
        }
        attempt(combat, {
            type: 'playCard',
            cardInstanceId: card.instanceId,
            targetId: FIRST_ENEMY_ID,
        }, transcript);
    }
}

// One seeded scripted fight: play every card in hand, end the turn, repeat.
function runScriptedFight(enemyId, seed, track)
{
    const combat = startFight(fixtureRegistries(), null, {
        seed,
        track,
        enemyIds: [enemyId],
        deckIds: [...realDeckIds, ...FIXTURE_DECK_IDS],
    });
    const transcript = {
        events: [],
        errors: [],
        saves: [],
    };
    for (let turn = 0; turn < TURNS && !combat.result; turn += 1)
    {
        playHand(combat, transcript);
        attempt(combat, {type: 'endTurn'}, transcript);
        if (!combat.result)
        {
            transcript.saves.push(serializeCombatSnapshot(combat));
        }
    }
    return {
        combat,
        text: JSON.stringify({
            transcript,
            eventLog: combat.eventLog,
            rngCounters: combat.rng.getCounters(),
        }),
    };
}

test('seeded fights are byte-identical with cause tracking on and off', () =>
{
    for (const enemyId of encounters)
    {
        for (const seed of SEEDS)
        {
            const off = runScriptedFight(enemyId, seed, false);
            const on = runScriptedFight(enemyId, seed, true);
            assert.equal(on.text, off.text, `${enemyId} seed ${seed}`);
        }
    }
});

test('the scripted fights really log events and take saves', () =>
{
    const {combat, text} = runScriptedFight(encounters[0], SEEDS[0], false);
    assert.ok(combat.eventLog.length > 20);
    assert.ok(JSON.parse(text).transcript.saves.length > 0);
});

test('tracked ids and chains repeat exactly across two identical runs', () =>
{
    const summarise = (run) => run.combat.eventLog.map((event) => (
        {
            id: CauseIdOf(run.combat, event),
            chain: CauseChain(run.combat, event).map((entry) => entry.id),
        }
    ));
    const first = summarise(runScriptedFight(encounters[1], SEEDS[1], true));
    const second = summarise(runScriptedFight(encounters[1], SEEDS[1], true));
    assert.deepEqual(first, second);
    assert.ok(first.some((entry) => entry.id !== null));
});

test('every tracked event chain starts at a command and ends at the event', () =>
{
    const run = runScriptedFight(encounters[2], SEEDS[0], true);
    const tracked = run.combat.eventLog.filter((event) => CauseIdOf(run.combat, event) !== null);
    assert.ok(tracked.length > 20);
    for (const event of tracked)
    {
        const chain = CauseChain(run.combat, event);
        assert.equal(chain[0].kind, 'command');
        assert.equal(chain.at(-1).id, CauseIdOf(run.combat, event));
    }
});

test('tracking costs nothing in the saved payload', () =>
{
    const registries = fixtureRegistries();
    const plain = startFight(registries, null, {deckIds: realDeckIds});
    const tracked = startFight(registries, null, {deckIds: realDeckIds});
    EnableCauseTracking(tracked);
    assert.equal(
        JSON.stringify(serializeCombatSnapshot(tracked)),
        JSON.stringify(serializeCombatSnapshot(plain)),
    );
});
