// A headless fight around one fixture card, for the Power, compose and play-chain tests.
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createCombat, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import { botCardTargetId } from '../../tools/simbot.mjs';
import fixture from '../fixtures/codex-findings.json' with { type: 'json' };

export const FIRST = 0;
export const STEP = 1;

function fixtureCard(base, cardOverrides)
{
    const source = contentBundle.cards.find(card => card.type === fixture.baseCardType);
    return {
        ...base.cards.get(source.id),
        id: fixture.cardId,
        costRule: 'fixed',
        cost: FIRST,
        manaCost: FIRST,
        staminaCost: FIRST,
        effects: [],
        triggers: [structuredClone(fixture.trigger)],
        ...cardOverrides,
    };
}

function playerWithDeck()
{
    const deck = Array.from({ length: fixture.deckSize }, (_, index) => (
        {
            instanceId: `${fixture.playerId}${index}`,
            cardId: fixture.cardId,
            upgraded: false,
        }
    ));
    return {
        ...fixture.player,
        id: fixture.playerId,
        classId: fixture.playerClassId,
        relicIds: [],
        deck,
    };
}

export function StartFight(cardOverrides, combatOptions = {})
{
    const base = createRegistries(contentBundle);
    const card = fixtureCard(base, cardOverrides);
    const registries = {
        ...base,
        cards: {
            ...base.cards,
            get: (id) => (id === fixture.cardId ? card : base.cards.get(id)),
            has: (id) => id === fixture.cardId || base.cards.has(id),
        },
    };
    return createCombat({
        registries,
        rng: createRng(fixture.seed),
        player: playerWithDeck(),
        enemyIds: fixture.enemyIds,
        ...combatOptions,
    });
}

export function PlayFirstCard(combat)
{
    const card = combat.piles.hand[FIRST];
    const targetId = botCardTargetId(combat.registries, combat, card, combat.enemies[FIRST].id);
    dispatch(combat, {
        type: fixture.playCommand,
        cardInstanceId: card.instanceId,
        targetId,
    });
}

/** Answers the pending card choice with its first candidate. */
export function AnswerChoice(combat)
{
    const [pendingId] = combat.pendingCardChoice.candidateIds;
    dispatch(combat, {
        type: fixture.choiceCommand,
        cardInstanceIds: [pendingId],
    });
}

/** Plays a card, then answers every choice it asks; returns how many it asked. */
export function AnswerAll(combat)
{
    let asked = FIRST;
    while (combat.pendingCardChoice)
    {
        AnswerChoice(combat);
        asked += STEP;
    }
    return asked;
}
