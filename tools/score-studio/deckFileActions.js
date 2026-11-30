// The deck commands behind File > New deck, Open deck and Save deck as: pure functions that
// return the new deck and the deck list holding it, so the dialogs only ask and show.
import fileTable from './deckFile.json' with { type: 'json' };
import { createCustomDeck } from './customDecks.js';
import { deckCatalogOptions } from './deckCatalog.js';
import {
    copyDeckList,
    createDeckFromSelection,
} from './deckListPanel.js';
import { UniqueDeckName } from './deckWorkspace.js';
import { StudioText } from './studioText.js';

export const DeckSource = Object.freeze({ ...fileTable.source });

function existingIds(state)
{
    return new Set((state.customDecks || []).map((row) => row.id));
}

// A name no deck in the catalog (built-in or custom) already has.
function freeName(state, requestedName, fallbackKey)
{
    const wanted = String(requestedName || '').trim() || StudioText(fallbackKey);
    return UniqueDeckName(
        deckCatalogOptions(state),
        wanted,
    );
}

function withClass(state, result, classId)
{
    if (!classId)
    {
        return result;
    }
    const deck = {
        ...result.deck,
        assignedClassId: classId,
    };
    const customDecks = (state.customDecks || []).concat(deck);
    return {
        deck,
        customDecks,
    };
}

function blankDeck(state, name, classId)
{
    const deck = createCustomDeck(
        {
            name,
            assignedClassId: classId || null,
        },
        existingIds(state),
    );
    return {
        deck,
        customDecks: [
            ...(state.customDecks || []),
            deck,
        ],
    };
}

/**
 * A new custom deck from the New deck dialog. request: name, classId (optional), source
 * (DeckSource), selectedIds (for selection) and copyDeckId (for copy).
 */
export function NewDeckFrom(state, request)
{
    const name = freeName(state, request.name, fileTable.defaultNameKey);
    const classId = request.classId || null;
    if (request.source === DeckSource.selection)
    {
        return withClass(
            state,
            createDeckFromSelection(state, name, request.selectedIds || []),
            classId,
        );
    }
    if (request.source === DeckSource.copy)
    {
        return withClass(
            state,
            copyDeckList(state, request.copyDeckId, name),
            classId,
        );
    }
    return blankDeck(state, name, classId);
}

/** A copy of any deck, built-in lists included, as a new custom deck. */
export function SaveDeckAs(state, deckId, name)
{
    return copyDeckList(
        state,
        deckId,
        freeName(state, name, fileTable.defaultNameKey),
    );
}
