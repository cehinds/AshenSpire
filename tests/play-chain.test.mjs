import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { ChainHolds, GroupValue } from '../src/engine/playChain.js';

const FIXTURE_URL = new URL('./fixtures/play-chain.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_URL));
const [firstCard] = fixture.cards;

function withFixture()
{
    const tagRows = fixture.cards.flatMap(card => card.tags.map(tagId => (
        {
            family: fixture.tagFamily,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    return createRegistries({
        ...contentBundle,
        cards: [
            ...contentBundle.cards,
            ...fixture.cards,
        ],
        tagging: [
            ...contentBundle.tagging,
            ...tagRows,
        ],
    });
}

function ref(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function startFight(watchId = fixture.watchId)
{
    const registries = withFixture();
    const deck = Array.from({ length: fixture.deckSize }, (_, index) => ref(firstCard.id, index));
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(fixture.seed),
        enemyIds: fixture.enemyIds,
        player: {
            ...fixture.player,
            deck,
        },
    });
    combat.piles.hand = [ref(watchId, watchId)];
    combat.player.block = fixture.firstCard;
    return combat;
}

function playCard(combat, cardId, index)
{
    const instance = ref(cardId, `play${index}`);
    combat.piles.hand.push(instance);
    dispatch(combat, {
        type: fixture.commands.play,
        cardInstanceId: instance.instanceId,
    });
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
    assert.equal(combat.player.counters.playLog.length, fixture.logAfterOnePlay);
    dispatch(combat, { type: fixture.commands.endTurn });
    assert.equal(combat.player.counters.playLog.length, fixture.logAfterReset);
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

function playPower(combat, cardId)
{
    playCard(combat, cardId, fixture.firstCard);
}

test('a power exhausts when played and keeps firing its trigger', () =>
{
    const { fightId, exhaustPile, moverId, moverBlock, triggerBlock } = fixture.power;
    const combat = startFight();
    combat.piles.hand = [];
    playPower(combat, fightId);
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
    playPower(combat, turnId);
    assert.equal(combat.player[stateKey].length, 1);
    dispatch(combat, { type: fixture.commands.endTurn });
    assert.equal(combat.player[stateKey].length, 0);
});

test('atLeast makes the trigger wait for a longer run', () =>
{
    const { watchId, plays, expectBlock } = fixture.runScenario;
    const combat = startFight(watchId);
    plays.forEach((cardId, index) => playCard(combat, cardId, index));
    assert.equal(combat.player.block, expectBlock);
});
