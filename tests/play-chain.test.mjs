import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dispatch } from '../src/engine/combat.js';
import { ChainHolds, GroupValue, PlayLogOf } from '../src/engine/playChain.js';
import { LoadFixture, PlayFixtureCard, StartFixtureFight } from './combatRulesHarness.mjs';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/play-chain.json', import.meta.url));
const fixture = LoadFixture(FIXTURE_PATH);
const [firstCard] = fixture.cards;

function startFight(watchId = fixture.watchId)
{
    const combat = StartFixtureFight(fixture, [watchId]);
    combat.player.block = fixture.firstCard;
    return combat;
}

function playCard(combat, cardId, index)
{
    PlayFixtureCard(combat, fixture, cardId, index);
}

for (const scenario of fixture.scenarios)
{
    test(scenario.name, () =>
    {
        const combat = startFight();
        scenario.plays.forEach((cardId, index) => playCard(combat, cardId, index));
        assert.equal(combat.player.block, scenario.expectBlock);
    });
}

test('the play log empties when the next turn starts', () =>
{
    const combat = startFight();
    playCard(combat, firstCard.id, fixture.firstCard);
    assert.equal(PlayLogOf(combat, combat.player).length, fixture.logAfterOnePlay);
    dispatch(combat, { type: fixture.commands.endTurn });
    assert.equal(PlayLogOf(combat, combat.player).length, fixture.logAfterReset);
});

test('chain reads one group value and a named value', () =>
{
    const { tags, value } = fixture.groupCase;
    assert.equal(GroupValue(tags, fixture.family), value);
    for (const row of fixture.chainCases)
    {
        const named = row.value ?? undefined;
        assert.equal(ChainHolds(row.previous, row.candidate, fixture.family, named), row.holds);
    }
});

test('atLeast makes the trigger wait for a longer run', () =>
{
    const { watchId, plays, expectBlock } = fixture.runScenario;
    const combat = startFight(watchId);
    plays.forEach((cardId, index) => playCard(combat, cardId, index));
    assert.equal(combat.player.block, expectBlock);
});

test('a power exhausts when played and keeps firing its trigger', () =>
{
    const { fightId, exhaustPile, moverId, moverBlock, triggerBlock } = fixture.power;
    const combat = startFight();
    combat.piles.hand = [];
    playCard(combat, fightId, fixture.firstCard);
    assert.ok(combat.piles[exhaustPile].some(card => card.cardId === fightId));
    assert.equal(combat.player.block, moverBlock);
    playCard(combat, moverId, 1);
    playCard(combat, moverId, 2);
    assert.equal(combat.player.block, moverBlock * 3 + triggerBlock * 2);
});

test('a turn power is dropped when the next turn starts', () =>
{
    const { turnId, stateKey } = fixture.power;
    const combat = startFight();
    combat.piles.hand = [];
    playCard(combat, turnId, fixture.firstCard);
    assert.equal(combat.player[stateKey].length, 1);
    dispatch(combat, { type: fixture.commands.endTurn });
    assert.equal(combat.player[stateKey].length, 0);
});
