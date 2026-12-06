import { fightSetupConfig } from '../content/generated/fightSetupConfig.js';

const NOT_FOUND = -1;
const ONE_CARD = 1;
const INSTANCE_PREFIX = fightSetupConfig.poseInstancePrefix;

function takeCard(pool, cardId)
{
    const index = pool.findIndex((card) => card.cardId === cardId);
    return index === NOT_FOUND
        ? null
        : pool.splice(index, ONE_CARD)[0];
}

/**
 * Poses the named cards as the hand. A card the deck already holds is moved from it, so the
 * deck keeps its size; only a card the deck lacks is made new. The rest go back to the draw pile.
 */
export function PoseHandFromDeck(combat, cardIds)
{
    const pool = [...combat.piles.draw, ...combat.piles.hand];
    const hand = cardIds.map((cardId, index) => takeCard(pool, cardId) ?? {
        cardId,
        instanceId: `${INSTANCE_PREFIX}${index}`,
        upgraded: false,
    });
    combat.piles.hand = hand;
    combat.piles.draw = pool;
}
