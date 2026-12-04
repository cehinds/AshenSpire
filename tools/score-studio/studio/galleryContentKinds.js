// Which tile kinds and which tiles a gallery shows for its content choice. The "all" choice shows
// every kind in sections; each other choice shows one. The toolbar's counts and selection read it.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { ListLoadouts } from '../loadoutStore.js';
import { state } from './studioState.js';
import { GalleryKind } from '../workingContext.js';
import {
    ListsContentOf,
    VisibleListRows,
} from './listsGallery.js';
import {
    displayedIds,
    GetFilteredCards,
} from './cardGallery.js';
import { SortedFilteredItems } from './itemsGallery.js';

const { contentTypes } = toolbarConfig;
const ALL_CONTENT = toolbarConfig.allContentId;

function typeOf(contentId)
{
    return contentTypes.find(type => type.id === contentId);
}

function singleTypes()
{
    return contentTypes.filter(type => type.id !== ALL_CONTENT);
}

/** True when the gallery shows every kind in sections. */
export function ShowsAll(galleryKey)
{
    return ListsContentOf(galleryKey) === ALL_CONTENT;
}

/** The tile kinds a gallery shows now. */
export function ShownKinds(galleryKey)
{
    return ShowsAll(galleryKey)
        ? singleTypes().map(type => type.tileKind)
        : [typeOf(ListsContentOf(galleryKey)).tileKind];
}

/** How many records a content choice offers, before any filter. */
export function ContentCount(contentId)
{
    const counts = {
        cards: state.cards.length,
        items: state.items.length,
        decks: (state.customDecks || []).length,
        loadouts: ListLoadouts().length,
    };
    return contentId === ALL_CONTENT
        ? Object.values(counts).reduce((sum, count) => sum + count, 0)
        : counts[contentId];
}

function idsOfContent(galleryKey, contentId)
{
    if (contentId === GalleryKind.Cards)
    {
        return GetFilteredCards().map(card => card.id);
    }
    if (contentId === GalleryKind.Items)
    {
        return ShowsAll(galleryKey)
            ? SortedFilteredItems().map(({ entry }) => entry.key)
            : displayedIds[GalleryKind.Items] || [];
    }
    return VisibleListRows(galleryKey, contentId).map(row => row.id);
}

/** The tiles the gallery shows now as { kind, id }, across every shown kind. */
export function VisibleEntries(galleryKey)
{
    const contentIds = ShowsAll(galleryKey)
        ? singleTypes().map(type => type.id)
        : [ListsContentOf(galleryKey)];
    return contentIds.flatMap(contentId => idsOfContent(galleryKey, contentId).map(id => ({
        kind: typeOf(contentId).tileKind,
        id,
    })));
}
