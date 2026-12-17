import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch} from '../src/engine/combat.js';
import {
    CauseChain,
    CauseChildren,
    CauseIdOf,
    DisableCauseTracking,
    EnableCauseTracking,
} from '../src/engine/causeTracking.js';
import {
    endTurn,
    fixture,
    fixtureRegistries,
    playCard,
    startFight,
} from './helpers/cause-tracking-fight.mjs';

const KINDS_OF_CHAINED_TRIGGERS = [
    'command',
    'action',
    'event',
    'trigger',
    'action',
    'event',
    'trigger',
    'action',
    'event',
];
const CAPPED_CHAIN_LENGTH = 3;
const CAPPED_RECORDS = 6;
const ZONES_HOLDING_DISCARD = ['hand', 'discard'];
const PLAYER_ID = 'player';

function kinds(chain)
{
    return chain.map((entry) => entry.kind);
}

function lastOfType(events, type, targetId = null)
{
    return events.filter((event) => event.type === type
        && (targetId === null || event.targetId === targetId)).at(-1);
}

test('a played card chains from the playCard command through its action', () =>
{
    const combat = startFight(fixtureRegistries(), [], {track: true});
    const {events} = playCard(combat, fixture.moverId);
    const gained = events.find((event) => event.type === 'blockGained');
    const chain = CauseChain(combat, gained);
    assert.equal(chain[0].kind, 'command');
    assert.equal(chain[0].label.type, 'playCard');
    assert.equal(chain.at(-1).kind, 'event');
    assert.equal(chain.at(-2).kind, 'action');
    assert.equal(chain.at(-2).label.cardId, fixture.moverId);
});

test('an enemy attack chains from endTurn through its action to the damage', () =>
{
    const combat = startFight(fixtureRegistries(), [], {track: true});
    const {events} = endTurn(combat);
    const damage = events.find((event) => event.type === 'damageDealt'
        && event.targetId === PLAYER_ID);
    const chain = CauseChain(combat, damage);
    assert.equal(chain[0].label.type, 'endTurn');
    assert.equal(chain.at(-2).kind, 'action');
    assert.equal(chain.at(-2).label.op, 'damage');
    assert.ok(chain.at(-2).label.moveId);
    assert.equal(chain.at(-1).label.type, 'damageDealt');
});

test('a card trigger firing chains event, trigger, then the action it queued', () =>
{
    const registries = fixtureRegistries(ZONES_HOLDING_DISCARD);
    const combat = startFight(registries, [fixture.onDamageId], {track: true});
    const {events} = endTurn(combat);
    const reaction = lastOfType(events, 'blockGained', PLAYER_ID);
    const chain = CauseChain(combat, reaction);
    const trigger = chain.find((entry) => entry.kind === 'trigger');
    assert.equal(trigger.label.originKind, 'card');
    assert.equal(trigger.label.originId, fixture.onDamageId);
    assert.deepEqual(kinds(chain).slice(-4), ['event', 'trigger', 'action', 'event']);
    const damageEvent = chain.at(-4);
    assert.equal(damageEvent.label.type, 'damageDealt');
    assert.equal(chain.at(-3).id, trigger.id);
});

test('chained triggers keep every link back to the command', () =>
{
    const registries = fixtureRegistries(ZONES_HOLDING_DISCARD);
    const combat = startFight(registries, [fixture.onDamageId, fixture.onBlockId], {track: true});
    const {events} = endTurn(combat);
    const last = lastOfType(events, 'blockGained', PLAYER_ID);
    const chain = CauseChain(combat, last);
    assert.deepEqual(kinds(chain), KINDS_OF_CHAINED_TRIGGERS);
    assert.equal(chain[0].label.type, 'endTurn');
    assert.equal(chain[3].label.originId, fixture.onDamageId);
    assert.equal(chain[6].label.originId, fixture.onBlockId);
});

test('children of a trigger name the actions it queued', () =>
{
    const registries = fixtureRegistries();
    const combat = startFight(registries, [fixture.onPlayId], {track: true});
    const {events} = playCard(combat, fixture.moverId);
    const last = lastOfType(events, 'blockGained');
    const chain = CauseChain(combat, last);
    const trigger = chain.find((entry) => entry.kind === 'trigger');
    const children = CauseChildren(combat, trigger.id);
    assert.ok(kinds(children).every((kind) => kind === 'action'));
    assert.ok(children.some((child) => child.id === chain.at(-2).id));
});

test('every event of a command has an increasing id in log order', () =>
{
    const registries = fixtureRegistries();
    const combat = startFight(registries, [fixture.onPlayId], {track: true});
    const {events} = playCard(combat, fixture.moverId);
    const ids = events.map((event) => CauseIdOf(combat, event));
    assert.ok(ids.every((id) => Number.isInteger(id)));
    assert.deepEqual(ids, [...ids].sort((first, second) => first - second));
});

test('the chain length limit cuts a long chain at its event end', () =>
{
    const registries = fixtureRegistries();
    const combat = startFight(registries, [fixture.onPlayId, fixture.onBlockId]);
    EnableCauseTracking(combat, {
        maxRecords: 500,
        maxChainLength: CAPPED_CHAIN_LENGTH,
    });
    const {events} = playCard(combat, fixture.moverId);
    const chain = CauseChain(combat, lastOfType(events, 'blockGained'));
    assert.equal(chain.length, CAPPED_CHAIN_LENGTH);
    assert.equal(chain.at(-1).kind, 'event');
});

test('the record cap evicts the root and the chain shows it was cut', () =>
{
    const registries = fixtureRegistries();
    const combat = startFight(registries, [fixture.onPlayId, fixture.onBlockId]);
    EnableCauseTracking(combat, {
        maxRecords: CAPPED_RECORDS,
        maxChainLength: 50,
    });
    const {events} = playCard(combat, fixture.moverId);
    const chain = CauseChain(combat, lastOfType(events, 'blockGained'));
    assert.ok(chain.length <= CAPPED_RECORDS);
    assert.notEqual(chain[0].causedBy, null);
});

test('a combat with tracking off, or turned off, reports no causes', () =>
{
    const combat = startFight(fixtureRegistries(), []);
    const {events} = playCard(combat, fixture.moverId);
    assert.equal(CauseIdOf(combat, events[0]), null);
    assert.deepEqual(CauseChain(combat, events[0]), []);
    EnableCauseTracking(combat);
    DisableCauseTracking(combat);
    assert.deepEqual(CauseChain(combat, events[0]), []);
});

test('a rejected command leaves the next command with the ids it would have had', () =>
{
    const control = startFight(fixtureRegistries(), [], {track: true});
    playCard(control, fixture.moverId);
    const expected = CauseIdOf(control, playCard(control, fixture.moverId).events[0]);
    const rejected = startFight(fixtureRegistries(), [], {track: true});
    playCard(rejected, fixture.moverId);
    assert.throws(() => dispatch(rejected, {
        type: 'playCard',
        cardInstanceId: 'fixture.cause.absent',
    }));
    const actual = CauseIdOf(rejected, playCard(rejected, fixture.moverId).events[0]);
    assert.equal(actual, expected);
});

test('a card own action is caused by the command, not by its cardPlayed trigger', () =>
{
    const combat = startFight(fixtureRegistries(), [fixture.onPlayId], {track: true});
    const {events} = playCard(combat, fixture.moverId);
    const gained = events.filter((event) => event.type === 'blockGained');
    const ownChain = CauseChain(combat, gained[0]);
    assert.deepEqual(kinds(ownChain), ['command', 'action', 'event']);
    assert.equal(ownChain[1].label.cardId, fixture.moverId);
    const triggered = CauseChain(combat, gained.at(-1));
    assert.deepEqual(kinds(triggered), ['command', 'event', 'trigger', 'action', 'event']);
    assert.equal(triggered[2].label.originId, fixture.onPlayId);
});
