// What row B's controls do in Studio: search and class choices reach Studio's gallery state, the
// All box selects tiles through Studio's selection, and Undo and Redo run Studio's history.
import rowB from '../config/rowBConfig.js';
import toolbarConfig from '../../galleryToolbarConfig.js';
import { ShareSearchWithItems } from '../../gallerySearchShare.js';
import {
    ClearSelectionOfKind,
    SelectAllOfKind,
    SelectionOf,
} from '../../gallerySelection.js';
import { ViewsFor } from '../../galleryToolbarModel.js';
import { StepHistory, UndoLast } from '../../history.js';
import { StudioUi, state } from '../../studioState.js';
import { ClassIdOfName } from './rowBEntries.js';
import { RenderCardsGrid } from '../../cardGallery.js';
import { RenderItemsGrid } from '../../itemsGallery.js';

const { filter: filterConfig, studioFilters } = rowB;
const CARD_KIND = toolbarConfig.tileKinds.card;
const NOTHING = 0;
const ONE_STEP = 1;
const NO_SELECTION = false;
const ALL_SELECTED = true;
const SOME_SELECTED = null;

/** Puts the query into Studio's card and item search boxes, so its own filters read it too. */
export function SyncStudioSearch(query)
{
    const [cardSearchId, itemSearchId] = studioFilters.searchIds;
    const cardSearch = document.getElementById(cardSearchId);
    if (cardSearch)
    {
        cardSearch.value = query;
    }
    ShareSearchWithItems({
        showsAll: true,
        itemSearch: document.getElementById(itemSearchId),
        query,
        renderItems: () => undefined,
    });
}

function singleClassId(filter, classNames)
{
    const classless = filterConfig.classlessName;
    const named = classNames.filter(name => name !== classless && filter.classes.has(name));
    const onlyOne = named.length === ONE_STEP && !filter.classes.has(classless);
    return onlyOne
        ? ClassIdOfName(named[NOTHING])
        : null;
}

/** Makes Studio's class and sort choices follow the popover (one class, or all of them). */
export function SyncStudioToolbar(filter, classNames)
{
    const classId = singleClassId(filter, classNames) ?? toolbarConfig.classes.allId;
    const sort = toolbarConfig.sortIds[filter.sort] ?? toolbarConfig.defaultSort;
    for (const view of ViewsFor(toolbarConfig.allContentId))
    {
        view.classId = classId;
        view.sort = sort;
    }
}

function idsOfKind(rows, kind)
{
    return rows.filter(row => row.kind === kind).map(row => row.id);
}

function shownKinds(rows)
{
    return [...new Set(rows.map(row => row.kind))];
}

/** Selects (or clears) the shown rows through Studio's selection. */
export function SelectShown(rows, checked)
{
    for (const kind of shownKinds(rows))
    {
        if (!checked)
        {
            ClearSelectionOfKind(kind);
            continue;
        }
        const ids = idsOfKind(rows, kind);
        if (kind === CARD_KIND)
        {
            StudioUi.cardSelectionUi?.select(ids);
            continue;
        }
        SelectAllOfKind(kind, ids);
    }
}

/** True when every shown row is selected, false when none is, null when some are. */
export function ShownSelectionState(rows)
{
    if (!rows.length)
    {
        return NO_SELECTION;
    }
    const picked = rows.filter(row => SelectionOf(row.kind).isSelected(row.id)).length;
    if (picked === rows.length)
    {
        return ALL_SELECTED;
    }
    return picked === NOTHING
        ? NO_SELECTION
        : SOME_SELECTED;
}

/** Whether Studio has something to undo and to redo. */
export function HistoryAvailable()
{
    return {
        undo: state.undoStack.length > NOTHING,
        redo: state.redoStack.length > NOTHING,
    };
}

/** Undoes the last change. */
export function UndoChange()
{
    UndoLast();
}

/** Draws the card and item grids again, so the Reload button asks for every picture again. */
export function RedrawGalleryGrids()
{
    RenderCardsGrid();
    RenderItemsGrid();
}

/** Redoes the change last undone. */
export function RedoChange()
{
    StepHistory({
        undo: NOTHING,
        redo: ONE_STEP,
    });
}
