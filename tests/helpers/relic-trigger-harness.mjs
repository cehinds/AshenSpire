// Mounts one relic rule in a live fight and plays cards through the real dispatcher
// (scenarios in tests/fixtures/relic-trigger-play-ordinals.json).
import { dispatch } from '../../src/engine/combat.js';
import { fight } from '../elementFixture.mjs';

function mountRelic(combat, fixture, trigger)
{
    const relic = fixture.relic;
    combat.propertyMounts[fixture.playerKey][relic.sourceKey] = {
        kind: relic.kind,
        id: relic.id,
        instanceId: relic.id,
        rules: [
            {
                tag: relic.tag,
                triggers: [
                    {
                        do: fixture.defaultDo,
                        ...structuredClone(trigger),
                    },
                ],
            },
        ],
    };
}

function relicFires(combat, fixture)
{
    return combat.eventLog
        .filter((event) => event.type === fixture.firedEvent && event.relicId === fixture.relic.id)
        .length;
}

// The first card of the type in the fight's own deck, so no test names a card that Studio edits.
function cardIdOfType(combat, fixture, type)
{
    const deck = fixture.deckPiles.flatMap((pile) => combat.piles[pile]);
    const match = deck.find((entry) => combat.registries.cards.get(entry.cardId).type === type);
    return match.cardId;
}

function playOne(combat, fixture, cardKey)
{
    const card = fixture.cards[cardKey];
    const cardId = cardIdOfType(combat, fixture, card.type);
    const hand = combat.piles.hand[0];
    const targetId = card.targetsEnemy
        ? combat.enemies[0].id
        : null;
    hand.cardId = cardId;
    hand.upgraded = false;
    combat.player.energy = fixture.playResources;
    combat.player.mana = fixture.playResources;
    combat.player.stamina = fixture.playResources;
    dispatch(combat, {
        type: fixture.playAction,
        cardInstanceId: hand.instanceId,
        targetId,
    });
}

/** For each play in the scenario, how many times the relic fired on that play. */
export function RunRelicOrdinalScenario(fixture, scenario)
{
    const { combat } = fight();
    mountRelic(combat, fixture, scenario.trigger);
    return scenario.plays.map((cardKey) =>
    {
        const before = relicFires(combat, fixture);
        playOne(combat, fixture, cardKey);
        return relicFires(combat, fixture) - before;
    });
}
