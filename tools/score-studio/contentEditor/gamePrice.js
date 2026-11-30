// A card row's price as the game charges it: the composed card with this session's edits laid
// over it, resolved by the game's own resolveCard. Lessons and tags apply as they do in play.
import { isCostOptOut } from '../../../src/model/actionCosts.js';
import { resolveCard } from '../../../src/model/registries.js';
import { registries } from '../studio/studioCore.js';
import { CloneJson, GetFieldValue } from './fieldPaths.js';

// Each card id's row as first shown, so only keys edited since then replace the composed card's.
// Keyed by id, so a row the JSON view replaces keeps the same baseline.
const shownRows = new Map();

function shownRow(card)
{
    if (!shownRows.has(card.id))
    {
        shownRows.set(card.id, CloneJson(card));
    }
    return shownRows.get(card.id);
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

// The card the game composed for this id, with copies of the row's edited keys set or removed.
// Copies, because the resolver freezes what it reads and the editor keeps changing its rows.
function gameDefinition(card)
{
    if (!registries.cards.has(card.id))
    {
        return CloneJson(card);
    }
    const definition = { ...registries.cards.get(card.id) };
    for (const key of editedKeys(card))
    {
        if (key in card)
        {
            definition[key] = CloneJson(card[key]);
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

/** A copy of the value at `path` in the card's row as first shown; undefined when it had none. */
export function ShownValue(card, path)
{
    return CloneJson(GetFieldValue(shownRow(card), path));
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
