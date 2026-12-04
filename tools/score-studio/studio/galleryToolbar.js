// The single-row gallery toolbar for the Cards and Items galleries:
// [All + count] ...spacer... [undo redo] [search] [type] [class] [Filter], plus the batch bar.
// It is built once at boot; later renders only update counts, the badge and the selection.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import {
    ListLoadouts,
    OnLoadoutsChanged,
} from '../loadoutStore.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';
import { DomEvent } from './kit/dom.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import { SyncTileChecks } from './kit/tileActions.js';
import { GalleryClasses } from './galleryClasses.js';
import {
    ClassPickerRows,
    ToolbarFilterCount,
    ToolbarViewFor,
} from './galleryToolbarModel.js';
import { CreateFilterMenu } from './galleryFilterMenu.js';
import {
    BuildCount,
    BuildHistoryGroup,
    BuildSpacer,
    BuildToolsSlot,
    SetCountText,
} from './galleryToolbarParts.js';
import {
    ClearSelectionOfKind,
    InstallSelectionProviders,
    OnGallerySelectionChanged,
    OnGalleryRendered,
    SelectAllOfKind,
    SelectionOf,
} from './gallerySelection.js';
import {
    ListsContentOf,
    RefreshAllLists,
    RenderLists,
    SetListsContent,
    ShowsLists,
    VisibleListIds,
} from './listsGallery.js';
import {
    displayedIds,
    GetFilteredCards,
    RenderCardsGrid,
} from './cardGallery.js';
import {
    ItemsFilteredByLoadout,
    RenderItemsGrid,
} from './itemsGallery.js';
import { ResetGalleryFilters } from './filterPanel.js';
import { GalleryKind } from '../workingContext.js';

const {
    layout,
    galleries,
    contentTypes,
    css,
    ids,
    dom,
    dropdown,
    textKeys,
    selectors,
    idTemplates,
    classes: classConfig,
    rowOrder,
} = toolbarConfig;
const toolbars = new Map();

function typeOf(contentId)
{
    return contentTypes.find(type => type.id === contentId);
}

function contentCount(contentId)
{
    const counts = {
        cards: state.cards.length,
        items: state.items.length,
        decks: (state.customDecks || []).length,
        loadouts: ListLoadouts().length,
    };
    return counts[contentId];
}

function typeRows()
{
    return contentTypes.map(type => ({
        id: type.id,
        label: StudioText(type.labelKey),
        meta: String(contentCount(type.id)),
    }));
}

function classRows()
{
    return ClassPickerRows(
        GalleryClasses(),
        {
            all: StudioText(textKeys.classAll),
            classless: StudioText(textKeys.classClassless),
        },
    );
}

function node(tag, className = '')
{
    const created = document.createElement(tag);
    created.className = className;
    return created;
}

function pickerTexts(label)
{
    return {
        searchPlaceholder: label,
        emptyText: StudioText(textKeys.typePlaceholder),
    };
}

function mountPicker(host, rows, selectedId, label, onPick)
{
    const picker = CreateSearchableDropdown({
        doc: document,
        items: rows,
        texts: pickerTexts(label),
        config: dropdown,
        initialIds: [selectedId],
        onSelectionChange: ids_ => ids_[0] && onPick(ids_[0]),
    });
    host.replaceChildren(picker.node);
}

function applyLayout()
{
    const root = document.documentElement;
    for (const [name, variable] of Object.entries(layout.variables))
    {
        root.style.setProperty(variable, `${layout[name]}${layout.unit}`);
    }
}

function kindOptions(galleryKey)
{
    const contentId = ListsContentOf(galleryKey);
    if (contentId === GalleryKind.Cards)
    {
        const types = [...new Set(state.cards.map(card => card.type).filter(Boolean))].sort();
        return types.map(type => ({
            id: type,
            label: type,
        }));
    }
    return contentId === GalleryKind.Items
        ? toolbarConfig.itemKinds.map(kind => ({
            id: kind,
            label: kind,
        }))
        : [];
}

function legacyCount(galleryKey)
{
    const badge = document.getElementById(galleries[galleryKey].filterCountId);
    return Number(badge?.textContent) || 0;
}

function rerenderContent(galleryKey)
{
    if (ShowsLists(galleryKey))
    {
        RenderLists(galleryKey);
        return;
    }
    if (ListsContentOf(galleryKey) === GalleryKind.Cards)
    {
        RenderCardsGrid();
        return;
    }
    RenderItemsGrid();
}

function clickLegacy(galleryKey)
{
    document.getElementById(galleries[galleryKey].filtersButtonId)?.click();
}

function filterModel(galleryKey, toolbar)
{
    const view = () => ToolbarViewFor(ListsContentOf(galleryKey));
    return {
        get view()
        {
            return view();
        },
        kindOptions: () => kindOptions(galleryKey),
        setSort: (sortId) =>
        {
            view().sort = sortId;
            toolbar.afterChange();
        },
        toggleKind: (kindId, on) =>
        {
            const kinds = view().kinds;
            if (on)
            {
                kinds.add(kindId);
            }
            else
            {
                kinds.delete(kindId);
            }
            toolbar.afterChange();
        },
        openMoreFilters: () => clickLegacy(galleryKey),
        clearAll: () =>
        {
            const fresh = ToolbarViewFor(ListsContentOf(galleryKey));
            fresh.classId = classConfig.allId;
            fresh.sort = toolbarConfig.defaultSort;
            fresh.kinds.clear();
            ResetGalleryFilters(ListsContentOf(galleryKey));
            toolbar.afterChange();
        },
        badgeCount: () => ToolbarFilterCount(view()) + legacyCount(galleryKey),
    };
}

function selectionKind(galleryKey)
{
    return typeOf(ListsContentOf(galleryKey)).tileKind;
}

function visibleIds(galleryKey)
{
    if (ShowsLists(galleryKey))
    {
        return VisibleListIds(galleryKey);
    }
    return ListsContentOf(galleryKey) === GalleryKind.Cards
        ? GetFilteredCards().map(card => card.id)
        : displayedIds[GalleryKind.Items] || [];
}

function buildSelectAll(galleryKey)
{
    const label = node(dom.label, css.selectAllWrap);
    const box = document.createElement(dom.input);
    box.type = dom.checkbox;
    box.id = FillConfigTemplate(idTemplates.selectAll, { gallery: galleryKey });
    box.addEventListener(DomEvent.Change, () =>
    {
        const kind = selectionKind(galleryKey);
        if (box.checked)
        {
            SelectAllOfKind(kind, visibleIds(galleryKey));
        }
        else
        {
            ClearSelectionOfKind(kind);
        }
    });
    const text = node(dom.span);
    text.textContent = StudioText(textKeys.selectAll);
    label.append(
        box,
        text,
    );
    return {
        label,
        box,
    };
}

function buildBatchBar(galleryKey)
{
    const bar = node(dom.div, css.batchBar);
    bar.id = FillConfigTemplate(idTemplates.batchBar, { gallery: galleryKey });
    bar.hidden = true;
    const count = node(dom.span);
    const hint = node(dom.span, css.muted);
    hint.textContent = StudioText(textKeys.batchHint);
    const clear = node(dom.button, css.batchButton);
    clear.type = dom.buttonType;
    clear.textContent = StudioText(textKeys.batchClear);
    clear.addEventListener(
        DomEvent.Click,
        () => ClearSelectionOfKind(selectionKind(galleryKey)),
    );
    bar.append(
        count,
        hint,
        clear,
    );
    return {
        bar,
        count,
    };
}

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
        actions,
        filter: toolbar.filter.node,
        legacy,
    };
    parts.row.replaceChildren(...rowOrder.map(partId => rowNodes[partId]));
}

function buildToolbar(galleryKey)
{
    const parts = rowParts(galleryKey);
    const toolbar = {
        galleryKey,
        typeHost: node(dom.div, css.typeHost),
        classHost: node(dom.div, css.classHost),
        selectAll: buildSelectAll(galleryKey),
        count: BuildCount(),
        batch: buildBatchBar(galleryKey),
        signature: '',
        afterChange: () => refreshGallery(galleryKey),
    };
    toolbar.filter = CreateFilterMenu(filterModel(galleryKey, toolbar));
    assembleRow(parts, toolbar);
    parts.row.parentElement.append(toolbar.batch.bar);
    parts.search.addEventListener(DomEvent.Input, () => RenderLists(galleryKey));
    toolbars.set(galleryKey, toolbar);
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
    refreshGallery(galleryKey);
}

// The shown count is measured on a full refresh; a checkbox click only reads it.
function recountVisible(toolbar)
{
    toolbar.visibleIds = visibleIds(toolbar.galleryKey);
}

// Select all follows the shown tiles only; hidden picks still count for the batch bar.
function pickedVisibleCount(toolbar, selection)
{
    return toolbar.visibleIds.filter(id => selection.isSelected(id)).length;
}

function syncSelection(toolbar)
{
    const galleryKey = toolbar.galleryKey;
    const kind = selectionKind(galleryKey);
    const selection = SelectionOf(kind);
    const picked = selection.count();
    if (toolbar.visibleIds === undefined)
    {
        recountVisible(toolbar);
    }
    const total = toolbar.visibleIds.length;
    const pickedShown = pickedVisibleCount(toolbar, selection);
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
    for (const type of contentTypes)
    {
        const tileSelector = FillConfigTemplate(selectors.tile, { kind: type.tileKind });
        const grid = document.querySelector(tileSelector)?.parentElement;
        if (grid)
        {
            SyncTileChecks(grid, type.tileKind);
        }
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
        (id) =>
        {
            view.classId = id;
            toolbar.afterChange();
        },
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
