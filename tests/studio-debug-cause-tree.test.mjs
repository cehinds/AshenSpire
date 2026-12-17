import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from '../src/dev/studioDebugCauseNodes.json' with { type: 'json' };
import { CauseNode, CreateCauseTree } from '../src/dev/studioDebugCauseTree.js';
import { CombatIdOf } from '../src/dev/studioDebugCombatId.js';
import { CauseChain, CauseChildren } from '../src/engine/causeTracking.js';
import {
    endTurn,
    fixture,
    fixtureRegistries,
    playCard,
    startFight,
} from './helpers/cause-tracking-fight.mjs';

const { toGame, toStudio } = protocol.inspectMessages;
const { causeRef } = protocol;
const FIRST = 0;
const REQUEST = 7;

function treeFor(combat)
{
    const posted = [];
    const tree = CreateCauseTree({
        post: (kind, payload) => posted.push({ kind, payload }),
        combat: () => combat,
    });
    return {
        posted,
        ask: (kind, payload) => tree.handlers[kind](
            {
                [causeRef.combatField]: CombatIdOf(combat),
                ...payload,
            },
        ),
    };
}

function playedBlock()
{
    const combat = startFight(fixtureRegistries(), [], { track: true });
    const { events } = playCard(combat, fixture.moverId);
    return {
        combat,
        gained: events.find((event) => event.type === 'blockGained'),
    };
}

test('the path is the chain root first, each record described on one line', () =>
{
    const { combat, gained } = playedBlock();
    const run = treeFor(combat);
    const id = CauseChain(combat, gained).at(-1).id;
    run.ask(toGame.causePath, { requestId: REQUEST, id });
    const { kind, payload } = run.posted[FIRST];
    assert.equal(kind, toStudio.causePath);
    assert.equal(payload.requestId, REQUEST);
    assert.deepEqual(
        payload.nodes.map((node) => node.kind),
        CauseChain(combat, gained).map((record) => record.kind),
    );
    assert.ok(payload.nodes.every((node) => node.summary.length > FIRST));
    assert.equal(payload.truncated, false);
});

test('a played card names the card on its command and its action', () =>
{
    const { combat, gained } = playedBlock();
    const chain = CauseChain(combat, gained);
    const command = CauseNode(combat, chain[FIRST]);
    const action = CauseNode(combat, chain.at(-2));
    assert.equal(command.target.kind, 'card');
    assert.equal(command.target.id, fixture.moverId);
    assert.equal(action.target.id, fixture.moverId);
    assert.equal(command.rowId, chain[FIRST].id);
});

test('an event node points at the nearest row above it, an action at the command', () =>
{
    const { combat, gained } = playedBlock();
    const chain = CauseChain(combat, gained);
    const action = CauseNode(combat, chain.at(-2));
    assert.equal(action.rowId, chain[FIRST].id);
    const event = CauseNode(combat, chain.at(-1));
    assert.equal(event.rowId, chain.at(-1).id);
});

test('children come a page at a time with the total', () =>
{
    const { combat, gained } = playedBlock();
    const run = treeFor(combat);
    const root = CauseChain(combat, gained)[FIRST];
    run.ask(toGame.causeChildren, {
        requestId: REQUEST,
        id: root.id,
        offset: FIRST,
        limit: 1,
    });
    const { kind, payload } = run.posted[FIRST];
    assert.equal(kind, toStudio.causeChildren);
    assert.equal(payload.nodes.length, 1);
    assert.equal(payload.total, CauseChildren(combat, root.id).length);
    assert.equal(payload.offset, FIRST);
});

test('a page reaches the child Studio follows, even past the usual page', () =>
{
    const combat = startFight(fixtureRegistries(), [], { track: true });
    endTurn(combat);
    const root = CauseChain(combat, combat.eventLog.at(-1))[FIRST];
    const children = CauseChildren(combat, root.id);
    const last = children.at(-1);
    const run = treeFor(combat);
    run.ask(toGame.causeChildren, {
        requestId: REQUEST,
        id: root.id,
        offset: FIRST,
        limit: 1,
        until: last.id,
    });
    const ids = run.posted[FIRST].payload.nodes.map((node) => node.id);
    assert.equal(ids.at(-1), last.id);
    assert.equal(ids.length, children.length);
});

test('a page is never larger than the configured maximum', () =>
{
    const combat = startFight(fixtureRegistries(), [], { track: true });
    endTurn(combat);
    const run = treeFor(combat);
    const root = CauseChain(combat, combat.eventLog.at(-1))[FIRST];
    run.ask(toGame.causeChildren, {
        requestId: REQUEST,
        id: root.id,
        limit: config.page.max * 2,
    });
    assert.ok(run.posted[FIRST].payload.nodes.length <= config.page.max);
});

test('a trigger firing names the card, status or relic that carries it', () =>
{
    const registries = fixtureRegistries(['hand', 'discard']);
    const combat = startFight(registries, [fixture.onDamageId], { track: true });
    const { events } = endTurn(combat);
    const reaction = events.filter((event) => event.type === 'blockGained').at(-1);
    const trigger = CauseChain(combat, reaction).find((record) => record.kind === 'trigger');
    const node = CauseNode(combat, trigger);
    assert.equal(node.target.kind, trigger.label.originKind);
    assert.equal(node.target.id, trigger.label.originId);
});

test('a request for a record the fight no longer holds answers with nothing', () =>
{
    const combat = startFight(fixtureRegistries(), [], { track: true });
    const run = treeFor(combat);
    run.ask(toGame.causePath, { requestId: REQUEST, id: 987654 });
    assert.deepEqual(run.posted[FIRST].payload.nodes, []);
    const none = treeFor(null);
    none.ask(toGame.causeChildren, { requestId: REQUEST, id: FIRST });
    assert.deepEqual(none.posted[FIRST].payload.nodes, []);
});

test('a reference to a cause in an earlier fight is refused, never answered from this one', () =>
{
    const first = startFight(fixtureRegistries(), [], { track: true });
    const drawn = playCard(first, fixture.moverId);
    const earlierId = CauseChain(first, drawn.events.find((event) => event.type === 'blockGained'))
        .at(-1).id;
    const second = startFight(fixtureRegistries(), [], { track: true });
    endTurn(second);
    const run = treeFor(second);
    run.ask(toGame.causePath, {
        requestId: REQUEST,
        id: earlierId,
        [causeRef.combatField]: CombatIdOf(first),
    });
    const { payload } = run.posted[FIRST];
    assert.deepEqual(payload.nodes, []);
    assert.equal(payload[causeRef.staleField], true);
});
