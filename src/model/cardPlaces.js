// Whether a card may enter a place (deck, hand, rewards, shops): its category's flags decide,
// read from the card types registry the run's content carries.
import {
    CardIsPlayable,
    CardMayEnter,
    CardPlaces,
} from '../../engine/kernel/cardCategory.js';

export { CardPlaces };

function cardRow(registries, cardId)
{
    return registries?.cards?.has?.(cardId)
        ? registries.cards.get(cardId)
        : undefined;
}

/**
 * @param {object} registries The run's registries.
 * @param {string} cardId The card id.
 * @param {string} place A CardPlaces key.
 * @returns {boolean} False when the card's category keeps it out of that place.
 */
export function CardEntersPlace(registries, cardId, place)
{
    return CardMayEnter(registries?.balance?.cardTypes, cardRow(registries, cardId), place);
}

/** True unless the definition's category says it is never played. */
export function CategoryAllowsPlay(registries, definition)
{
    return CardIsPlayable(registries?.balance?.cardTypes, definition);
}
