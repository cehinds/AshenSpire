// A card row's price as the game charges it: the composed card with this session's edits laid
// over it, resolved by the game's own resolveCard. Lessons and tags apply as they do in play.
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { resolveCard } from '../../../src/model/registries.js';
import { registries } from '../studio/studioCore.js';

// Each row as it was first shown, so only the keys edited since then replace the composed card's.
const shownRows = new WeakMap();

function shownRow(card)
{
    if (!shownRows.has(card))
    {
        shownRows.set(card, structuredClone(card));
    }
    return shownRows.get(card);
}

function editedKeys(card)
{
    const shown = shownRow(card);
    const keys = new Set([
        ...Object.keys(shown),
        ...Object.keys(card),
    ]);
    return [...keys].filter((key) => JSON.stringify(shown[key]) !== JSON.stringify(card[key]));
}

// The card the game composed for this id, with the row's edited keys set or removed.
function gameDefinition(card)
{
    if (!registries.cards.has(card.id))
    {
        return card;
    }
    const definition = { ...registries.cards.get(card.id) };
    for (const key of editedKeys(card))
    {
        if (key in card)
        {
            definition[key] = card[key];
            continue;
        }
        delete definition[key];
    }
    return definition;
}

function registriesWith(definition)
{
    return {
        ...registries,
        cards: {
            ...registries.cards,
            has: (id) => id === definition.id || registries.cards.has(id),
            get: (id) =>
                id === definition.id
                    ? definition
                    : registries.cards.get(id),
        },
    };
}

/** True when the game prices the card by the cost formula, once lessons and edits apply. */
export function IsFormulaPriced(card)
{
    shownRow(card);
    return !isCostOptOut(gameDefinition(card));
}

/** The SP the game charges for the card row, through the game's own card resolver. */
export function GamePrice(card)
{
    const definition = gameDefinition(card);
    return resolveCard(registriesWith(definition), { cardId: card.id }).cost;
}
