// Read-only class views and persisted custom decks share one selector vocabulary.
import { StudioText } from './studioText.js';
import {
    GetLoadout,
    ListLoadouts,
} from './loadoutStore.js';
import { ClassEntries } from './studio/contentIds.js';

const ALL_DECK_ID = 'all';
const CLASS_DECK_PREFIX = 'class:';
const SUBCLASS_LIST_PREFIX = 'subclass-list.';
const SHARED_CLASS_ID = 'colorless';
const ITEMS_CONTEXT = 'items';
const CARDS_CONTEXT = 'cards';
const DeckKind = Object.freeze(
    {
        all: 'all',
        class: 'class',
        custom: 'custom',
        loadout: 'loadout',
    },
);
const KIND_TEXT_KEYS = Object.freeze(
    {
        [DeckKind.class]: 'toolsDialogs.deckCatalog.classKind',
        [DeckKind.custom]: 'toolsDialogs.deckCatalog.customKind',
        [DeckKind.loadout]: 'toolsDialogs.deckCatalog.loadoutKind',
    },
);
const unique = values => [...new Set(values || [])];
// A custom class a project character plays is that character's own class in the game, so the
// class list shows the character's class once and not the custom class beside it.
const adoptedCustomClassIds = (state, classRows) => new Set(
    (state.characterOverrides || [])
        .filter(record => classRows.some(row => row.id === record.id))
        .map(record => record.classId),
);
const classesFor = state =>
{
    const rows = [
        ...ClassEntries(),
        {
            id: SHARED_CLASS_ID,
            name: StudioText('toolsDialogs.deckCatalog.shared'),
        },
    ];
    const adopted = adoptedCustomClassIds(state, rows);
    for (const row of state.customClasses || [])
    {
        if (!rows.some(existing => existing.id === row.id) && !adopted.has(row.id))
        {
            rows.push({
                id: row.id,
                name: row.name || row.id,
            });
        }
    }
    return rows;
};
const itemClass = item => item.class || item.classId || item.assignedClassId || SHARED_CLASS_ID;

function deckGroupName(isClassList)
{
    return isClassList
        ? StudioText('toolsDialogs.deckCatalog.classGroup')
        : StudioText('toolsDialogs.deckCatalog.customGroup');
}

function deckOptionLabel(deck)
{
    if (deck.kind === DeckKind.all)
    {
        return StudioText('toolsDialogs.deckCatalog.all');
    }
    const kindName = StudioText(KIND_TEXT_KEYS[deck.kind]);
    const activeTag = deck.isActiveDeckList
        ? StudioText('toolsDialogs.deckCatalog.activeTag')
        : '';
    return StudioText(
        'toolsDialogs.deckCatalog.option',
        {
            name: deck.name,
            kind: kindName,
            active: activeTag,
        },
    );
}

// A loadout read like a deck, so the item filters and the list panel treat both alike.
function loadoutAsDeck(loadout)
{
    return {
        ...loadout,
        group: StudioText('toolsDialogs.deckCatalog.loadoutGroup'),
        kind: DeckKind.loadout,
        readOnly: false,
        virtual: false,
        cardIds: [],
        itemKeys: [...loadout.itemKeys],
    };
}

export function resolveStudioDeck(state, id)
{
    const cards = state.cards || [], items = state.items || [];
    let deck;
    if (id === ALL_DECK_ID)
    {
        deck = {
            id,
            name: StudioText('toolsDialogs.deckCatalog.all'),
            kind: DeckKind.all,
            group: null,
            readOnly: true,
            virtual: true,
            cardIds: cards.map(card => card.id),
            itemKeys: items.map(item => item.key),
        };
    }
    else if (typeof id === 'string' && id.startsWith(CLASS_DECK_PREFIX))
    {
        const row = classesFor(state).find(entry =>
            entry.id === id.slice(CLASS_DECK_PREFIX.length)
        );
        if (!row)
        {
            return null;
        }
        deck = {
            id,
            name: row.name,
            classId: row.id,
            assignedClassId: row.id,
            kind: DeckKind.class,
            group: deckGroupName(true),
            readOnly: true,
            virtual: true,
            cardIds: cards.filter(card => (card.class || SHARED_CLASS_ID) === row.id).map(card =>
                card.id
            ),
            itemKeys: items.filter(item => itemClass(item) === row.id).map(item => item.key),
        };
    }
    else if (GetLoadout(id))
    {
        deck = loadoutAsDeck(GetLoadout(id));
    }
    else
    {
        const row = (state.customDecks || []).find(entry => entry.id === id);
        if (!row)
        {
            return null;
        }
        const classList = row.id.startsWith(SUBCLASS_LIST_PREFIX);
        deck = {
            ...row,
            kind: classList
                ? DeckKind.class
                : DeckKind.custom,
            group: deckGroupName(classList),
            readOnly: classList,
            virtual: false,
            cardIds: [...(row.cardIds || [])],
            itemKeys: [],
        };
    }
    const cardIds = unique(deck.cardIds), itemKeys = unique(deck.itemKeys);
    const knownCards = new Set(cards.map(card => card.id)),
        knownItems = new Set(items.map(item => item.key));
    return {
        ...deck,
        cardIds,
        itemKeys,
        missingCardIds: cardIds.filter(value => !knownCards.has(value)),
        missingItemKeys: itemKeys.filter(value => !knownItems.has(value)),
    };
}

// The Items filter also lists loadouts, where equipment lists now live.
export function deckCatalogOptions(state, { withLoadouts = false } = {})
{
    const loadoutIds = withLoadouts
        ? ListLoadouts().map(row => row.id)
        : [];
    const ids = [
        ALL_DECK_ID,
        ...classesFor(state).map(row => `${CLASS_DECK_PREFIX}${row.id}`),
        ...(state.customDecks || []).map(row => row.id),
        ...loadoutIds,
    ];
    return unique(ids).map(id => resolveStudioDeck(state, id)).filter(Boolean).map(deck => ({
        id: deck.id,
        value: deck.id,
        name: deck.name,
        label: deckOptionLabel(deck),
        group: deck.group,
        kind: deck.kind,
        readOnly: deck.readOnly,
        cardCount: deck.cardIds.length,
        itemCount: deck.itemKeys.length,
    }));
}

// null is the unfiltered All view; an invalid/deleted ID matches nothing.
export function filterMembership(state, id, context = CARDS_CONTEXT)
{
    if (id === ALL_DECK_ID)
    {
        return null;
    }
    const deck = resolveStudioDeck(state, id);
    if (!deck)
    {
        return new Set();
    }
    return new Set(
        context === ITEMS_CONTEXT
            ? deck.itemKeys
            : deck.cardIds,
    );
}
