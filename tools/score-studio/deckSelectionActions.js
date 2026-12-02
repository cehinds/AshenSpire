// Pure deck edits for the selection bar: remove, duplicate, move and copy the checked cards.
import {
    addSelectedCardsToDeck,
    removeSelectedCardsFromDeck,
} from './cardSelection.js';
import {
    AddCopies,
    PruneAllCopies,
} from './deckCopies.js';

/** The deck list without the cards in one deck (their copy counts go too). */
export function RemoveFromDeck(decks, deckId, cardIds)
{
    return PruneAllCopies(removeSelectedCardsFromDeck(decks, deckId, cardIds));
}

/** The deck list with one more copy of each card in the deck. */
export function DuplicateInDeck(decks, deckId, cardIds)
{
    return AddCopies(decks, deckId, cardIds);
}

/** The deck list with the cards added to the target deck, the source keeping them. */
export function CopyToDeck(decks, targetId, cardIds)
{
    return addSelectedCardsToDeck(decks, targetId, cardIds);
}

/** The deck list with the cards taken out of the source deck and added to the target. */
export function MoveToDeck(decks, sourceId, targetId, cardIds)
{
    if (sourceId === targetId)
    {
        return decks;
    }
    return RemoveFromDeck(CopyToDeck(decks, targetId, cardIds), sourceId, cardIds);
}
