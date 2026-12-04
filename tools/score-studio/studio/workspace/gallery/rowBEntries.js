// Row B's own rows from Studio's data, used until the gallery's entries adapter names its own
// source (SetEntriesSource). One row per card, item, deck and loadout, in the filter's shape.
import rowB from '../config/rowB.json' with { type: 'json' };
import { ListLoadouts } from '../../../loadoutStore.js';
import { COLORLESS_CLASS } from '../../cardGallery.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { GalleryClasses } from '../../galleryClasses.js';
import { state } from '../../studioState.js';

const { classlessName } = rowB.filter;
const NO_CP = 0;

function classNameOf(classId)
{
    if (!classId || classId === COLORLESS_CLASS)
    {
        return classlessName;
    }
    const known = GalleryClasses().find(row => row.id === classId);
    return known?.name ?? classId;
}

function deckIdsOfCard(cardId)
{
    return (state.customDecks ?? [])
        .filter(deck => (deck.cardIds ?? []).includes(cardId))
        .map(deck => deck.id);
}

function cardRow(card)
{
    const scored = ScoreCardEntry(card);
    return {
        kind: 'card',
        id: card.id,
        name: card.name ?? card.id,
        cls: classNameOf(card.class),
        cp: scored.cp ?? NO_CP,
        rank: String(scored.rank),
        shifted: scored.rank !== state.baselineRanks?.[card.id],
        deckIds: deckIdsOfCard(card.id),
    };
}

function itemRow(item)
{
    const id = item.key ?? item.id;
    return {
        kind: 'item',
        id,
        name: item.name ?? id,
        cls: classNameOf(item.class ?? item.classId),
        cp: NO_CP,
    };
}

function deckRow(deck)
{
    return {
        kind: 'deck',
        id: deck.id,
        name: deck.name ?? deck.id,
        cls: classNameOf(deck.class ?? deck.classId),
        cp: NO_CP,
    };
}

function loadoutRow(loadout)
{
    return {
        kind: 'loadout',
        id: loadout.id,
        name: loadout.name ?? loadout.id,
        cls: classNameOf(loadout.class ?? loadout.classId),
        cp: NO_CP,
    };
}

/** Every Studio record as a filter row: cards, equipment, decks and loadouts. */
export function StudioFallbackEntries()
{
    return [
        ...ListLoadouts().map(loadoutRow),
        ...(state.customDecks ?? []).map(deckRow),
        ...state.cards.map(cardRow),
        ...state.items.map(itemRow),
    ];
}

/** The class names the filter popover lists: Studio's classes, then Classless. */
export function StudioClassNames()
{
    return [...GalleryClasses().map(row => row.name), classlessName];
}

/** A class name's id, for Studio's own class filter; Classless has none. */
export function ClassIdOfName(name)
{
    return GalleryClasses().find(row => row.name === name)?.id ?? null;
}
