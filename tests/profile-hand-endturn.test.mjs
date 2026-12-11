import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ProfileFight, DeckOf, KeywordCardId } from './helpers/profile-hand-combat.mjs';
import { dispatch } from '../src/engine/combat.js';

const FIXTURE_PATH = new URL('./fixtures/profile-hand-rules/endTurn.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const KEYWORDS_BY_KIND = Object.freeze({
    plain: [],
    retain: ['retain'],
    ethereal: ['ethereal'],
});
const EVENT = Object.freeze({
    discarded: 'cardDiscarded',
    exhausted: 'cardExhausted',
    shuffled: 'deckShuffled',
});
const TURN_END_REASON = 'turnEnd';
const HAND_REFRESH_REASON = 'handRefresh';
const ROUND_REFRESH_REASON = 'configuredRoundRefresh';

function fightHolding(testCase)
{
    const combat = ProfileFight({
        rows: testCase.rows,
        deck: DeckOf(24),
    });
    const instances = Object.entries(fixture.cards).map(([name, kind]) => ({
        instanceId: name,
        cardId: KeywordCardId(combat, name, KEYWORDS_BY_KIND[kind]),
        upgraded: false,
    }));
    combat.piles.draw.push(...combat.piles.hand.splice(0));
    combat.piles.hand = instances;
    return combat;
}

const receiptIds = (events, type, reason) => events
    .filter(event => event.type === type && (!reason || event.reason === reason))
    .flatMap(event => event.cardInstanceIds || [event.cardInstanceId])
    .filter(id => Object.hasOwn(fixture.cards, id));

for (const testCase of fixture.cases)
{
    test(testCase.name, () =>
    {
        const combat = fightHolding(testCase);
        const { events } = dispatch(combat, { type: 'endTurn' });
        const handIds = combat.piles.hand.map(card => card.instanceId);
        for (const id of testCase.kept)
        {
            assert.ok(handIds.includes(id), `${id} stays in hand`);
        }
        assert.deepEqual(
            receiptIds(events, EVENT.discarded, TURN_END_REASON).sort(),
            [...testCase.discarded].sort(),
        );
        assert.deepEqual(
            receiptIds(events, EVENT.shuffled, HAND_REFRESH_REASON).sort(),
            [...testCase.shuffledBack].sort(),
        );
        assert.deepEqual(
            receiptIds(events, EVENT.exhausted).sort(),
            [...testCase.exhausted].sort(),
        );
        const roundShuffles = events.filter(event =>
            event.type === EVENT.shuffled && event.reason === ROUND_REFRESH_REASON
        );
        assert.equal(roundShuffles.length > 0, testCase.roundShuffle);
    });
}

test('a kept card shortens the next draw and burns no card into the discard pile', () =>
{
    const combat = fightHolding({ rows: [] });
    const { events } = dispatch(combat, { type: 'endTurn' });
    const burned = events.filter(event =>
        event.type === EVENT.discarded && event.reason === 'handFull'
    );
    assert.equal(combat.piles.hand.length, combat.handMax);
    assert.equal(burned.length, 0);
});
