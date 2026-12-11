// A card's category flags: how the card behaves (played, costed, dealt, offered, active), read
// from the card types registry so a category is data and no code names one.
import words from './cardCategory.json' with { type: 'json' };

/**
 * @param {object} cardTypes The card types registry (rows plus flag defaults).
 * @param {object | undefined} card The card row.
 * @returns {object} The card's flags: the defaults with its category's own flags on top.
 */
export function CardCategoryFlags(cardTypes, card)
{
    const row = (cardTypes?.[words.rowsKey] ?? [])
        .find((entry) => entry[words.rowIdKey] === card?.[words.typeField]);

    return {
        ...cardTypes?.[words.defaultsKey],
        ...row?.[words.flagsKey],
    };
}
