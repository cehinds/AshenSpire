import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/endTurn.json' with { type: 'json' };
import { ProfileFight, DeckOf, KeywordCardId, FIGHT } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';

function fightHolding(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(fixture.deckSize),
    });
    const instances = Object.entries(fixture.cards).map(([name, kind]) => ({
        instanceId: name,
        cardId: KeywordCardId(combat, name, FIGHT.keywordsByKind[kind]),
        upgraded: false,
    }));
    combat.piles.draw.push(...combat.piles.hand.splice(0));
    combat.piles.hand = instances;
    return combat;
}

function receiptIds(events, type, reason)
{
    return events
        .filter(event => event.type === type && (!reason || event.reason === reason))
        .flatMap(event => event.cardInstanceIds || [event.cardInstanceId])
        .filter(id => Object.hasOwn(fixture.cards, id))
        .sort();
}

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const combat = fightHolding(testCase);
        const { events } = dispatch(combat, { type: FIGHT.intents.endTurn });
        const handIds = combat.piles.hand.map(card => card.instanceId);
        for (const id of testCase.kept)
        {
            assert.ok(handIds.includes(id), id);
        }
        const { discarded, exhausted, shuffled } = FIGHT.events;
        const { turnEnd, handRefresh, roundRefresh } = FIGHT.reasons;
        const sorted = ids => [...ids].sort();
        assert.deepEqual(receiptIds(events, discarded, turnEnd), sorted(testCase.discarded));
        assert.deepEqual(
            receiptIds(events, shuffled, handRefresh),
            sorted(testCase.shuffledBack),
        );
        assert.deepEqual(receiptIds(events, exhausted), sorted(testCase.exhausted));
        const roundShuffles = events.filter(event =>
            event.type === shuffled && event.reason === roundRefresh
        );
        assert.equal(roundShuffles.length > 0, testCase.roundShuffle);
    });
}

test(fixture.names.keptShortensDraw, () =>
{
    const combat = fightHolding({ rows: [] });
    const { events } = dispatch(combat, { type: FIGHT.intents.endTurn });
    const burned = events.filter(event =>
        event.type === FIGHT.events.discarded && event.reason === FIGHT.reasons.handFull
    );
    assert.equal(combat.piles.hand.length, combat.handMax);
    assert.equal(burned.length, 0);
});
