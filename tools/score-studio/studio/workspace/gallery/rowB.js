// Row B, the gallery toolbar, as the mockup builds it: the controls in their order, the pin that
// folds the row away, and the bindings that tie each control to the shared filter state and
// to Studio (docs/design/studio-mockup-port.md, area B).
import kit from '../config/kit.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { OnGallerySelectionChanged } from '../../gallerySelection.js';
import { MakeComponent } from '../kit/components.js';
import { MakeReorderable, ReorderSubset } from '../kit/reorder.js';
import { WorkspaceToast } from '../kit/toast.js';
import { OpenMenuAnchor } from '../kit/menu.js';
import {
    EntriesSourceRows,
    FilteredEntries,
    GalleryFilterState,
    HasEntriesSource,
    SetClassVocabulary,
    SetEntriesSource,
    SetFilterQuery,
    SubscribeGalleryFilter,
} from './galleryFilterState.js';
import { BuildCodeTools } from './rowBCodeTools.js';
import { RenderToolbarExtras } from './rowBDisplay.js';
import { StudioClassNames, StudioFallbackEntries } from './rowBEntries.js';
import { BindGalleryFilter } from './rowBFilter.js';
import { InstallToolbarMenus } from './rowBToolbarMenus.js';
import {
    ArrangeBars,
    SyncBarVisibility,
    ToolbarBars,
    ToolbarControls,
} from '../toolbars/toolbarsRender.js';
import {
    IsPartShown,
    LoadToolbarPrefs,
    SaveToolbarPrefs,
} from './rowBToolbarPrefs.js';
import {
    HistoryAvailable,
    RedoChange,
    SelectShown,
    ShownSelectionState,
    SyncStudioSearch,
    SyncStudioToolbar,
    UndoChange,
} from './rowBStudio.js';

const { ids, classes, peek, toolbarOrder, textKeys } = rowB;
const REORDER_AXIS = 'x';
const ui = {
    prefs: LoadToolbarPrefs(),
    pinned: true,
    peekTimer: null,
};
const HISTORY_UNDO_INDEX = 0;
const HISTORY_REDO_INDEX = 1;
const ROW_STUDIO_EVENTS = [
    StudioEventNames.content,
    StudioEventNames.history,
];

function byId(id)
{
    return document.getElementById(id);
}

function toolbarNode()
{
    return byId(ids.toolbar);
}

function keyedControls()
{
    return [...ToolbarControls().values()];
}

/** The row's control keys in the order shown, with any control the order lacks last. */
export function ArrangedKeys(order, presentKeys)
{
    const present = new Set(presentKeys);
    const kept = order.filter(key => present.has(key));
    const missing = presentKeys.filter(key => !kept.includes(key));
    return [...kept, ...missing];
}

/** The pin at the row's right end: filled when pinned. */
export function ToolbarPin()
{
    let pin = byId(ids.pin);
    if (!pin)
    {
        pin = MakeComponent('pin');
        pin.id = ids.pin;
        pin.addEventListener(DomEvent.Click, event =>
        {
            event.stopPropagation();
            SetToolbarPinned(!ui.pinned);
        });
    }
    pin.classList.toggle(classes.pinned, ui.pinned);
    pin.setAttribute(classes.ariaPressed, String(ui.pinned));
    pin.title = StudioText(
        ui.pinned
            ? textKeys.unpinTip
            : textKeys.pinTip,
    );
    return pin;
}

function renderToolbar()
{
    const toolbar = toolbarNode();
    byId(ids.kindDropdown).hidden = true;
    byId(ids.classDropdown).hidden = true;
    byId(ids.codeTools).replaceChildren(BuildCodeTools());
    ui.prefs.order = ArrangedKeys(ui.prefs.order, [...ToolbarControls().keys()]);
    ArrangeBars(ui.prefs.order);
    toolbar.append(ToolbarPin());
    ApplyToolbarVisibility();
}

/** Hides the parts the user turned off; the row's other code never shows them again. */
export function ApplyToolbarVisibility()
{
    keyedControls().forEach(node =>
    {
        const key = node.dataset[toolbarOrder.keyAttribute];
        if (rowB.customize.parts.includes(key))
        {
            node.hidden = !IsPartShown(ui.prefs, key);
        }
    });
    SyncBarVisibility();
}

/** Where the row stands for the menus that change it. */
function toolbarHost()
{
    return {
        getPrefs: ToolbarPrefs,
        setPrefs: SetToolbarPrefs,
        isPinned: () => ui.pinned,
        setPinned: SetToolbarPinned,
    };
}

/** The parts' order and which are hidden, as a copy. */
export function ToolbarPrefs()
{
    return {
        order: [...ui.prefs.order],
        hidden: [...ui.prefs.hidden],
    };
}

/** Takes new prefs: keeps them in this browser and redraws the row in that order. */
export function SetToolbarPrefs(prefs)
{
    ui.prefs = prefs;
    SaveToolbarPrefs(ui.prefs);
    renderToolbar();
}

function applyChrome()
{
    const row = byId(ids.row);
    row.classList.toggle(classes.collapsed, !ui.pinned);
    if (ui.pinned)
    {
        row.classList.remove(classes.peek);
    }
    ToolbarPin();
}

/** Pins row B open, or folds it to a thin bar that drops down when pointed at. */
export function SetToolbarPinned(pinned)
{
    ui.pinned = pinned;
    applyChrome();
    WorkspaceToast(StudioText(
        pinned
            ? textKeys.pinnedToast
            : textKeys.foldedToast,
    ));
}

function setPeek(open)
{
    clearTimeout(ui.peekTimer);
    byId(ids.row).classList.toggle(classes.peek, open && !ui.pinned);
}

function closePeekLater()
{
    clearTimeout(ui.peekTimer);
    ui.peekTimer = setTimeout(() =>
    {
        const typing = toolbarNode().contains(document.activeElement);
        if (OpenMenuAnchor() || typing)
        {
            return;
        }
        setPeek(false);
    }, peek.closeMs);
}

function bindToolbarPeek()
{
    const handle = byId(ids.handle);
    const toolbar = toolbarNode();
    handle.addEventListener(kit.events.pointerEnter, () =>
    {
        clearTimeout(ui.peekTimer);
        ui.peekTimer = setTimeout(() => setPeek(true), peek.openMs);
    });
    handle.addEventListener(DomEvent.Click, () => setPeek(true));
    [handle, toolbar].forEach(node => node.addEventListener(kit.events.pointerLeave, closePeekLater));
    toolbar.addEventListener(kit.events.pointerEnter, () => clearTimeout(ui.peekTimer));
    document.addEventListener(kit.events.pointerDown, event =>
    {
        const row = byId(ids.row);
        if (!row.classList.contains(classes.peek) || OpenMenuAnchor())
        {
            return;
        }
        if (!event.target.closest?.(peek.insideSelector))
        {
            setPeek(false);
        }
    });
}

function paintSelectAll(rows)
{
    const box = byId(ids.selectAll);
    const selected = ShownSelectionState(rows);
    box.checked = selected === true;
    box.indeterminate = selected === null;
}

function paintHistory()
{
    const buttons = byId(ids.history).children;
    const available = HistoryAvailable();
    buttons[HISTORY_UNDO_INDEX].disabled = !available.undo;
    buttons[HISTORY_REDO_INDEX].disabled = !available.redo;
}

function paintRow()
{
    const rows = FilteredEntries();
    RenderToolbarExtras(rows.length);
    ApplyToolbarVisibility();
    paintSelectAll(rows);
    paintHistory();
}

function bindSearch()
{
    byId(ids.search).addEventListener(DomEvent.Input, event =>
    {
        SyncStudioSearch(event.target.value);
        SetFilterQuery(event.target.value);
    });
}

function bindSelectAll()
{
    byId(ids.selectAll).addEventListener(DomEvent.Change, event =>
    {
        SelectShown(FilteredEntries(), event.target.checked);
    });
}

function bindHistory()
{
    const buttons = [...byId(ids.history).children];
    buttons.forEach(button => button.addEventListener(rowB.events.mouseDown, event =>
    {
        event.preventDefault();
    }));
    buttons[HISTORY_UNDO_INDEX].addEventListener(DomEvent.Click, UndoChange);
    buttons[HISTORY_REDO_INDEX].addEventListener(DomEvent.Click, RedoChange);
}

function bindReorder()
{
    ToolbarBars().forEach(bar => MakeReorderable(bar, {
        itemSelector: toolbarOrder.itemSelector,
        // Read at each move: a bar in a left or right tray runs down, so it reorders by y.
        get axis()
        {
            return bar.closest(rowB.toolbars.selectors.vertical)
                ? kit.reorder.verticalAxis
                : REORDER_AXIS;
        },
        allowControls: true,
        onMove: (from, to, keys) =>
        {
            ReorderSubset(ui.prefs.order, key => key, keys, from, to);
            SetToolbarPrefs(ui.prefs);
        },
    }));
}

function followStudio()
{
    ROW_STUDIO_EVENTS.forEach(name => OnStudioEvent(name, () =>
    {
        SetClassVocabulary(StudioClassNames());
        paintRow();
    }));
    OnGallerySelectionChanged(() => paintSelectAll(FilteredEntries()));
}

/** Shows the card search Studio restored on load in row B's box and filters the gallery by it. */
export function RestoreRowBSearch()
{
    const [cardSearchId] = rowB.studioFilters.searchIds;
    const restored = byId(cardSearchId)?.value ?? '';
    const box = byId(ids.search);
    if (!box || !restored)
    {
        return;
    }
    box.value = restored;
    SetFilterQuery(restored);
}

/** Builds row B and binds it to the shared filter state and to Studio. */
export function InstallRowB()
{
    if (!toolbarNode())
    {
        return false;
    }
    if (!HasEntriesSource())
    {
        SetEntriesSource(StudioFallbackEntries);
    }
    SetClassVocabulary(StudioClassNames());
    renderToolbar();
    applyChrome();
    BindGalleryFilter(byId(ids.filter), EntriesSourceRows);
    bindSearch();
    bindSelectAll();
    bindHistory();
    bindReorder();
    InstallToolbarMenus(toolbarHost());
    bindToolbarPeek();
    followStudio();
    SubscribeGalleryFilter(() =>
    {
        const state = GalleryFilterState();
        SyncStudioToolbar(state.filter, state.classNames);
        paintRow();
    });
    paintRow();
    return true;
}
