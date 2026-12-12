// A deck holds each card once in cardIds; extra copies are counted in deck.copies (id to count).
const SINGLE_COPY = 1;

/** How many copies of a card the deck holds: 0 when it is not in the deck. */
export function CopiesOf(deck, cardId)
{
    if (!deck.cardIds.includes(cardId))
    {
        return 0;
    }
    return Math.max(SINGLE_COPY, Number(deck.copies?.[cardId]) || SINGLE_COPY);
}

/** The deck's size: every card, each counted by its copies. */
export function DeckSize(deck)
{
    return deck.cardIds.reduce((total, cardId) => total + CopiesOf(deck, cardId), 0);
}

/** The copies map without the cards the deck no longer holds, or none when it is empty. */
export function PrunedCopies(deck)
{
    const kept = Object.fromEntries(
        Object.entries(deck.copies || {}).filter(([cardId, count]) =>
            deck.cardIds.includes(cardId) && count > SINGLE_COPY
        ),
    );
    return Object.keys(kept).length
        ? kept
        : undefined;
}

function withCopies(deck, copies)
{
    const { copies: _dropped, ...rest } = deck;
    return copies
        ? {
            ...rest,
            copies,
        }
        : rest;
}

/** The deck without the stated copy counts of these cards, so a card added again counts once. */
export function WithoutCopiesOf(deck, cardIds)
{
    if (!deck.copies)
    {
        return deck;
    }
    const dropped = new Set(cardIds);
    const kept = Object.fromEntries(
        Object.entries(deck.copies).filter(([cardId]) => !dropped.has(cardId)),
    );
    return withCopies(
        deck,
        Object.keys(kept).length
            ? kept
            : undefined,
    );
}

/** The deck list with the card held at this many copies (at least one) in the deck. */
export function SetCopies(decks, deckId, cardId, count)
{
    return decks.map((deck) =>
    {
        if (deck.id !== deckId || !deck.cardIds.includes(cardId))
        {
            return deck;
        }
        const copies = { ...deck.copies };
        copies[cardId] = Math.max(SINGLE_COPY, Math.floor(Number(count)) || SINGLE_COPY);
        return withCopies(deck, copies);
    });
}

/** The deck list with one more copy of each card in the deck. */
export function AddCopies(decks, deckId, cardIds)
{
    return decks.map((deck) =>
    {
        if (deck.id !== deckId)
        {
            return deck;
        }
        const copies = { ...deck.copies };
        for (const cardId of cardIds.filter(id => deck.cardIds.includes(id)))
        {
            copies[cardId] = CopiesOf(deck, cardId) + SINGLE_COPY;
        }
        return withCopies(deck, copies);
    });
}

/** The deck list with copy counts dropped for cards a deck no longer holds. */
export function PruneAllCopies(decks)
{
    return decks.map(deck => deck.copies
        ? withCopies(deck, PrunedCopies(deck))
        : deck
    );
}
