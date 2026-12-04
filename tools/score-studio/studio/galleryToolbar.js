// The single-row gallery toolbar for the Cards and Items galleries:
// [All + count] ...spacer... [undo redo] [search] [type] [class] [Filter], plus the batch bar.
// It is built once at boot; later renders only update counts, the badge and the selection.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import { OnLoadoutsChanged } from '../loadoutStore.js';
import { DomEvent } from './kit/dom.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import { SyncAllTileChecks } from './kit/tileActions.js';
import { ToolbarViewFor, ViewsFor } from './galleryToolbarModel.js';
import { CreateFilterMenu } from './galleryFilterMenu.js';
import { BuildViewToggle } from './galleryViewMode.js';
import { ShowsAll } from './galleryContentKinds.js';
import { ShareSearchWithItems } from './gallerySearchShare.js';
import {
    RenderSections,
    SyncSections,
} from './gallerySections.js';
import {
    BuildCount,
    BuildHistoryGroup,
    BuildSpacer,
    BuildToolsSlot,
    SetCountText,
} from './galleryToolbarParts.js';
import {
    InstallSelectionProviders,
    OnGallerySelectionChanged,
    OnGalleryRendered,
    SelectionOf,
} from './gallerySelection.js';
import {
    ListsContentOf,
    RefreshAllLists,
    RenderLists,
    SetListsContent,
    VisibleListIds,
} from './listsGallery.js';
import {
    ItemsFilteredByLoadout,
    RenderItemsGrid,
} from './itemsGallery.js';
import {
    applyLayout,
    classRows,
    mountPicker,
    node,
    typeOf,
    typeRows,
} from './galleryToolbarPickers.js';
import { BuildActionsMenu } from './galleryActionsMenu.js';
import { filterModel, rerenderContent } from './galleryToolbarFilter.js';
import {
    buildBatchBar,
    buildSelectAll,
    pickedCount,
    visibleEntries,
} from './galleryToolbarSelection.js';

const {
    galleries,
    contentTypes,
    css,
    dom,
    textKeys,
    selectors,
    rowOrder,
} = toolbarConfig;
const toolbars = new Map();

function rowParts(galleryKey)
{
    const spec = galleries[galleryKey];
    const row = document.querySelector(spec.rowSelector);
    const byId = id => (id ? document.getElementById(id) : null);
    return {
        row,
        search: byId(spec.searchId),
        oldType: byId(spec.oldTypeSelectId),
        filtersButton: byId(spec.filtersButtonId),
        newButton: byId(spec.newButtonId),
        split: row.querySelector(selectors.balanceSplit),
        pool: row.querySelector(selectors.pool),
    };
}

function legacyHolder(parts, actionNodes)
{
    const legacy = node(dom.div);
    legacy.hidden = true;
    const known = new Set([
        parts.search,
        parts.oldType,
        parts.filtersButton,
        ...actionNodes,
    ]);
    const others = [...parts.row.children].filter(child => !known.has(child));
    legacy.append(
        parts.oldType,
        parts.filtersButton,
        ...others,
    );
    return legacy;
}

function assembleRow(parts, toolbar)
{
    const actions = node(dom.div, css.actions);
    const actionNodes = [
        parts.newButton,
        parts.split,
        parts.pool,
    ].filter(Boolean);
    const legacy = legacyHolder(parts, actionNodes);
    actions.append(...actionNodes);
    parts.row.classList.add(...css.row.split(dom.classSeparator));
    parts.search.classList.add(...css.search.split(dom.classSeparator));
    const rowNodes = {
        selectAll: toolbar.selectAll.label,
        count: toolbar.count,
        spacer: BuildSpacer(),
        history: BuildHistoryGroup(),
        search: parts.search,
        type: toolbar.typeHost,
        class: toolbar.classHost,
        tools: BuildToolsSlot(),
        actions: BuildActionsMenu(actions),
        display: BuildViewToggle(),
        filter: toolbar.filter.node,
        legacy,
    };
    rowOrder.forEach((partId) =>
    {
        rowNodes[partId].dataset[dom.partAttribute] = partId;
    });
    parts.row.replaceChildren(...rowOrder.map(partId => rowNodes[partId]));
}

function buildToolbar(galleryKey)
{
    const parts = rowParts(galleryKey);
    const toolbar = {
        galleryKey,
        row: parts.row,
        typeHost: node(dom.div, css.typeHost),
        classHost: node(dom.div, css.classHost),
        selectAll: buildSelectAll(galleryKey),
        count: BuildCount(),
        batch: buildBatchBar(galleryKey),
        signature: '',
        afterChange: () => refreshGallery(galleryKey),
        chooseType: contentId => chooseContent(galleryKey, contentId),
        chooseClass: classId => chooseClass(galleryKey, classId),
    };
    toolbar.filter = CreateFilterMenu(filterModel(galleryKey, toolbar));
    assembleRow(parts, toolbar);
    parts.row.parentElement.append(toolbar.batch.bar);
    parts.search.addEventListener(DomEvent.Input, () =>
    {
        ShareSearchWithItems({
            showsAll: ShowsAll(galleryKey),
            itemSearch: document.getElementById(galleries.items.searchId),
            query: parts.search.value,
            renderItems: RenderItemsGrid,
        });
        RenderLists(galleryKey);
        RenderSections(galleryKey);
    });
    toolbars.set(galleryKey, toolbar);
}

function chooseClass(galleryKey, classId)
{
    ViewsFor(ListsContentOf(galleryKey)).forEach((each) =>
    {
        each.classId = classId;
    });
    toolbars.get(galleryKey).afterChange();
}

function chooseContent(galleryKey, contentId)
{
    const type = typeOf(contentId);
    if (type.gallery && type.gallery !== galleryKey)
    {
        SetListsContent(galleryKey, galleries[galleryKey].content);
        SetListsContent(type.gallery, contentId);
        document.querySelector(FillConfigTemplate(selectors.tab, { tab: type.gallery }))?.click();
        return;
    }
    SetListsContent(galleryKey, contentId);
    SyncSections(galleryKey);
    refreshGallery(galleryKey);
}

// The shown count is measured on a full refresh; a checkbox click only reads it.
function recountVisible(toolbar)
{
    toolbar.visibleEntries = visibleEntries(toolbar.galleryKey);
}

// Select all follows the shown tiles only; hidden picks still count for the batch bar.
function pickedVisibleCount(toolbar)
{
    return toolbar.visibleEntries
        .filter(entry => SelectionOf(entry.kind).isSelected(entry.id)).length;
}

function syncSelection(toolbar)
{
    const galleryKey = toolbar.galleryKey;
    const picked = pickedCount(galleryKey);
    if (toolbar.visibleEntries === undefined)
    {
        recountVisible(toolbar);
    }
    const total = toolbar.visibleEntries.length;
    const pickedShown = pickedVisibleCount(toolbar);
    toolbar.selectAll.box.checked = total > 0 && pickedShown === total;
    toolbar.selectAll.box.indeterminate = pickedShown > 0 && pickedShown < total;
    SetCountText(
        toolbar.count,
        total,
        ToolbarViewFor(ListsContentOf(galleryKey)).sort,
    );
    toolbar.batch.bar.hidden = picked === 0;
    toolbar.batch.count.textContent = StudioText(
        textKeys.batchCount,
        { count: picked },
    );
}

function syncTileChecks()
{
    for (const type of contentTypes.filter(candidate => candidate.tileKind))
    {
        SyncAllTileChecks(document, type.tileKind);
    }
}

function refreshPickers(toolbar)
{
    const galleryKey = toolbar.galleryKey;
    const contentId = ListsContentOf(galleryKey);
    const view = ToolbarViewFor(contentId);
    const classes = classRows();
    const signature = JSON.stringify([
        typeRows(),
        classes,
        contentId,
        view.classId,
    ]);
    if (signature === toolbar.signature)
    {
        return;
    }
    toolbar.signature = signature;
    mountPicker(
        toolbar.typeHost,
        typeRows(),
        contentId,
        StudioText(textKeys.typeLabel),
        id => chooseContent(galleryKey, id),
    );
    mountPicker(
        toolbar.classHost,
        classes,
        view.classId,
        StudioText(textKeys.classLabel),
        classId => chooseClass(galleryKey, classId),
    );
}

function refreshGallery(galleryKey)
{
    const toolbar = toolbars.get(galleryKey);
    if (!toolbar)
    {
        return;
    }
    refreshPickers(toolbar);
    toolbar.filter.update();
    rerenderContent(galleryKey);
    recountVisible(toolbar);
    syncSelection(toolbar);
    syncTileChecks();
}

/** Each gallery's toolbar row, for the dock's row B to hold. */
export function GalleryToolbarRows()
{
    return [...toolbars.values()].map(toolbar => ({
        galleryKey: toolbar.galleryKey,
        row: toolbar.row,
    }));
}

/** Brings every toolbar's counts, badge and selection up to date; cheap when nothing changed. */
export function RefreshGalleryToolbars()
{
    for (const galleryKey of toolbars.keys())
    {
        const toolbar = toolbars.get(galleryKey);
        refreshPickers(toolbar);
        toolbar.filter.update();
        recountVisible(toolbar);
        syncSelection(toolbar);
    }
    syncTileChecks();
    RefreshAllLists();
    for (const galleryKey of toolbars.keys())
    {
        SyncSections(galleryKey);
    }
}

function refreshAfterLoadoutChange()
{
    if (ItemsFilteredByLoadout())
    {
        RenderItemsGrid();
    }
    RefreshGalleryToolbars();
}

// A grid drew again (search, filter reset): the shown count moved, so count it and re-sync.
function RefreshAfterRender()
{
    for (const toolbar of toolbars.values())
    {
        recountVisible(toolbar);
        syncSelection(toolbar);
    }
}

// A checkbox click changes only the picked count and the tiles' checked marks.
function RefreshSelectionState()
{
    for (const toolbar of toolbars.values())
    {
        syncSelection(toolbar);
    }
    syncTileChecks();
}

/** Builds both galleries' toolbars. */
export function Wire()
{
    applyLayout();
    InstallSelectionProviders();
    for (const galleryKey of Object.keys(galleries))
    {
        buildToolbar(galleryKey);
    }
    OnGallerySelectionChanged(RefreshSelectionState);
    OnGalleryRendered(RefreshAfterRender);
    // Loadout edits skip SyncAllViews, so the tiles and type counts follow the store directly.
    OnLoadoutsChanged(refreshAfterLoadoutChange);
    StudioUi.galleryToolbarUi = { refresh: RefreshGalleryToolbars };
}
