// A card's category flags: how the card behaves (played, costed, dealt, offered, active), read
// from the card types registry so a category is data and no code names one.
import words from './cardCategory.json' with { type: 'json' };

const FLAG_OFF = false;

/** The places a card category can keep a card out of, by the name callers pass. */
export const CardPlaces = Object.freeze(
    Object.fromEntries(Object.keys(words.placeFlags).map((place) => [place, place])),
);

function categoryIdOf(card)
{
    return card?.[words.typeField] ?? card?.[words.fallbackTypeField];
}

/**
 * The flags of a card's category.
 * @param {object} cardTypes The card types registry (rows plus flag defaults).
 * @param {object | undefined} card The card row.
 * @returns {object} The card's flags: the defaults with its category's own flags on top.
 */
export function CardCategoryFlags(cardTypes, card)
{
    const categoryId = categoryIdOf(card);
    const row = (cardTypes?.[words.rowsKey] ?? [])
        .find((entry) => entry[words.rowIdKey] === categoryId);

    return {
        ...cardTypes?.[words.defaultsKey],
        ...row?.[words.flagsKey],
    };
}

/**
 * Whether the card may enter a place.
 * @param {object} cardTypes The card types registry.
 * @param {object | undefined} card The card row.
 * @param {string} place A key of the placeFlags table: deck, hand, rewards or shops.
 * @returns {boolean} False when the card's category keeps it out of that place.
 */
export function CardMayEnter(
    cardTypes,
    card,
    place,
)
{
    const flag = words.placeFlags[place];

    return CardCategoryFlags(cardTypes, card)[flag] !== FLAG_OFF;
}

/**
 * Whether the card can be played.
 * @param {object} cardTypes The card types registry.
 * @param {object | undefined} card The card row.
 * @returns {boolean} False when the card's category says it is never played.
 */
export function CardIsPlayable(cardTypes, card)
{
    return CardCategoryFlags(cardTypes, card)[words.playFlag] !== FLAG_OFF;
}

/**
 * Whether the card prints a cost.
 * @param {object} cardTypes The card types registry.
 * @param {object | undefined} card The card row.
 * @returns {boolean} False when the card's category has no cost, so its face prints none.
 */
export function CardHasCost(cardTypes, card)
{
    return CardCategoryFlags(cardTypes, card)[words.costFlag] !== FLAG_OFF;
}
