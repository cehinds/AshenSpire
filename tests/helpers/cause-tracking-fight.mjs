import { readFileSync } from 'node:fs';
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createCombat, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import { EnableCauseTracking } from '../../src/engine/causeTracking.js';

export const fixture = JSON.parse(
    readFileSync(new URL('../fixtures/cause-tracking.json', import.meta.url)),
);

const CARD_TAG_FAMILY = 'card';
const DEFAULT_ENEMY_IDS = ['wanderingSoldier'];
const DEFAULT_SEED = 9;
const DECK_SIZE = 10;
const PLAYER = {
    classId: 'reaver',
    hp: 500,
    maxHp: 500,
    maxStamina: 50,
    stamina: 40,
    maxMana: 50,
    mana: 40,
    energyMax: 50,
    drawPerTurn: 5,
};

export function fixtureRegistries(triggerZones = null)
{
    const tagRows = fixture.cards.flatMap((card) => fixture.tags.map((tagId) => (
        {
            family: CARD_TAG_FAMILY,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    return createRegistries({
        ...contentBundle,
        ...(triggerZones
            ? {balance: balanceWithZones(triggerZones)}
            : {}),
        cards: [...contentBundle.cards, ...fixture.cards],
        tagging: [...contentBundle.tagging, ...tagRows],
    });
}

function balanceWithZones(zones)
{
    const combatRules = contentBundle.balance.combatRules;
    return {
        ...contentBundle.balance,
        combatRules: {
            ...combatRules,
            cardTriggers: {
                ...combatRules.cardTriggers,
                zones,
            },
        },
    };
}

export function cardRef(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

/** A seeded fight with the given cards in hand; tracking is on only when asked. */
export function startFight(registries, handIds, options = {})
{
    const deckIds = options.deckIds
        ?? Array.from({length: DECK_SIZE}, () => fixture.moverId);
    const deck = deckIds.map((cardId, index) => cardRef(cardId, `deck${index}`));
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(options.seed ?? DEFAULT_SEED),
        enemyIds: options.enemyIds ?? DEFAULT_ENEMY_IDS,
        player: {
            ...PLAYER,
            deck,
        },
    });
    if (handIds)
    {
        combat.piles.hand = handIds.map((cardId, index) => cardRef(cardId, index));
    }
    combat.player.block = 0;
    if (options.track)
    {
        EnableCauseTracking(combat);
    }
    return combat;
}

export function playCard(combat, cardId)
{
    const card = cardRef(cardId, `play${combat.eventLog.length}`);
    combat.piles.hand.push(card);
    return dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
    });
}

export function endTurn(combat)
{
    return dispatch(combat, {
        type: 'endTurn',
    });
}
