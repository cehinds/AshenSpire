// The Decks and Loadouts content of a gallery: one tile per list in a grid that replaces the
// card or equipment grid while the toolbar's type picker shows Decks or Loadouts.
import listsConfig from './listsGallery.json' with { type: 'json' };
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { state } from './studioState.js';
import { StudioText } from '../studioText.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { RequestGalleryRedraw } from './workspace/gallery/galleryRedraw.js';
import { PluralStudioText } from './kit/plural.js';
import { ListLoadouts } from '../loadoutStore.js';
import { GalleryClassName } from './galleryClasses.js';
import {
    MatchesToolbar,
    SortRows,
    ToolbarViewFor,
} from './galleryToolbarModel.js';
import {
    RunTileAction,
    SyncTileChecks,
} from './kit/tileActions.js';
import {
    NotifyGalleryRendered,
    SelectionOf,
} from './gallerySelection.js';
import { DomEvent } from './kit/dom.js';
import {
    BuildGalleryTile,
    GalleryMetaText,
} from './galleryTile.js';

const {
    classes,
    tags,
    emptyTextKeys,
    textKeys,
} = listsConfig;
const { css, galleries } = toolbarConfig;
const LIST_KINDS = new Set([
    listsConfig.deckKind,
    listsConfig.loadoutKind,
]);
const contentOfGallery = new Map();
const accessors = {
    idOf: row => row.id,
    nameOf: row => row.name,
    classOf: row => row.classId,
};

function tileKindOf(contentId)
{
    return toolbarConfig.contentTypes.find(type => type.id === contentId)?.tileKind;
}

function classText(classId)
{
    return classId
        ? GalleryClassName(classId)
        : StudioText(textKeys.classless);
}

function namesOf(ids, records, idKey)
{
    const byId = new Map(records.map(record => [record[idKey], record.name]));
    return ids.map(id => byId.get(id) || id);
}

function deckRows()
{
    return (state.customDecks || [])
        .filter(deck => !deck.id?.startsWith(listsConfig.subclassListPrefix))
        .map(deck => ({
            id: deck.id,
            name: deck.name,
            classId: deck.assignedClassId,
            kind: listsConfig.deckKind,
            previewNames: namesOf(deck.cardIds || [], state.cards, 'id'),
            meta: PluralStudioText(
                textKeys.metaCards,
                (deck.cardIds || []).length,
            ),
        }));
}

function loadoutRows()
{
    return ListLoadouts().map(loadout => ({
        id: loadout.id,
        name: loadout.name,
        classId: loadout.assignedClassId,
        kind: listsConfig.loadoutKind,
        previewNames: namesOf(loadout.itemKeys, state.items, 'key'),
        meta: PluralStudioText(
            textKeys.metaItems,
            loadout.itemKeys.length,
        ),
    }));
}

function allRows(contentId)
{
    return tileKindOf(contentId) === listsConfig.deckKind
        ? deckRows()
        : loadoutRows();
}

function searchQuery(galleryKey)
{
    const input = document.getElementById(galleries[galleryKey].searchId);
    return (input?.value || '').trim().toLowerCase();
}

/** The rows of one list content the toolbar's class, search and sort leave visible. */
export function VisibleListRows(galleryKey, contentId)
{
    const view = ToolbarViewFor(contentId);
    const query = searchQuery(galleryKey);
    const rows = allRows(contentId).filter(row =>
        MatchesToolbar(view, row) && row.name.toLowerCase().includes(query)
    );
    return SortRows(
        view,
        rows,
        accessors,
        [],
    );
}

/** One deck or loadout tile; a click opens it. */
export function ListTile(row)
{
    return BuildGalleryTile({
        kind: row.kind,
        id: row.id,
        name: row.name,
        metaText: GalleryMetaText([
            classText(row.classId),
            row.meta,
        ]),
        previewNames: row.previewNames,
        onOpen: () => RunTileAction(
            listsConfig.editAction,
            {
                kind: row.kind,
                id: row.id,
                ids: [row.id],
            },
        ),
    });
}

function listsGrid(galleryKey)
{
    return document.getElementById(`${listsConfig.gridIdPrefix}${galleryKey}`);
}

function buildGrid(galleryKey)
{
    const grid = document.createElement(tags.tile);
    grid.id = `${listsConfig.gridIdPrefix}${galleryKey}`;
    grid.className = css.listsGrid;
    grid.hidden = true;
    document.getElementById(galleries[galleryKey].gridId).after(grid);
    return grid;
}

/** What a gallery's type picker shows now: cards, items, decks or loadouts. */
export function ListsContentOf(galleryKey)
{
    return contentOfGallery.get(galleryKey) || galleries[galleryKey].content;
}

/** True when the gallery shows deck or loadout tiles instead of cards or equipment. */
export function ShowsLists(galleryKey)
{
    return LIST_KINDS.has(tileKindOf(ListsContentOf(galleryKey)));
}

/** Redraws the gallery's list tiles (only when they are the content shown). */
export function RenderLists(galleryKey)
{
    if (IsWorkspaceOn())
    {
        RequestGalleryRedraw();
        return;
    }
    if (!ShowsLists(galleryKey))
    {
        return;
    }
    const contentId = ListsContentOf(galleryKey);
    const grid = listsGrid(galleryKey) || buildGrid(galleryKey);
    const rows = VisibleListRows(galleryKey, contentId);
    const tileKind = tileKindOf(contentId);
    grid.replaceChildren(...rows.map(ListTile));
    if (!rows.length)
    {
        const empty = document.createElement(tags.empty);
        empty.className = classes.empty;
        empty.textContent = StudioText(emptyTextKeys[tileKind]);
        grid.append(empty);
    }
    grid.dataset.contentId = contentId;
    SyncTileChecks(grid, tileKind);
    NotifyGalleryRendered();
}

function setSearchPlaceholder(galleryKey, contentId)
{
    const spec = galleries[galleryKey];
    const input = document.getElementById(spec.searchId);
    const key = toolbarConfig.contentTypes.find(type => type.id === contentId)
        ?.searchPlaceholderKey
        ?? spec.searchPlaceholderKey;
    if (input)
    {
        input.placeholder = StudioText(key);
    }
}

/** Switches a gallery to a content type, showing or hiding its list grid. */
export function SetListsContent(galleryKey, contentId)
{
    contentOfGallery.set(galleryKey, contentId);
    setSearchPlaceholder(galleryKey, contentId);
    const pane = document.querySelector(galleries[galleryKey].paneSelector);
    const showLists = ShowsLists(galleryKey);
    pane.classList.toggle(css.listsView, showLists);
    const grid = listsGrid(galleryKey) || buildGrid(galleryKey);
    grid.hidden = !showLists;
    RenderLists(galleryKey);
}

/** Redraws every gallery's list tiles after a deck, loadout or selection change. */
export function RefreshAllLists()
{
    for (const galleryKey of Object.keys(galleries))
    {
        RenderLists(galleryKey);
    }
}

/** The ids of the list tiles a gallery shows now. */
export function VisibleListIds(galleryKey)
{
    return ShowsLists(galleryKey)
        ? VisibleListRows(galleryKey, ListsContentOf(galleryKey)).map(row => row.id)
        : [];
}

/** The selection of the list kind a gallery shows; null when it shows cards or equipment. */
export function ListSelection(galleryKey)
{
    return ShowsLists(galleryKey)
        ? SelectionOf(tileKindOf(ListsContentOf(galleryKey)))
        : null;
}
