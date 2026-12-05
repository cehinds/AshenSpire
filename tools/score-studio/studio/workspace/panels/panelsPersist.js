// Keeps the dock in this browser: where the panes sit, which sections are folded and how each
// pane's sections are ordered and sized. A reload brings them back; ?layout=... starts fresh.
import persist from '../config/panelsPersist.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import {
    ApplyPanelsLayout,
    BuiltInLayoutNamed,
    FreshPanels,
    PanelsLayoutJson,
} from './panelsLayoutsModel.js';
import { RestoreSectionsUi, SnapshotSectionsUi } from './panelsSectionsModel.js';
import {
    GetFoldedKeys,
    GetPanels,
    GetZoneFit,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
    SetZoneFit,
    Subscribe,
} from './panelsStore.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${persist.storageSuffix}`;
const timer = { id: null };

function readStored()
{
    try
    {
        return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY));
    }
    catch
    {
        return null;
    }
}

function writeStored(value)
{
    try
    {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(value));
    }
    catch
    {
        // Storage is unavailable or full: the layout then lives for this page only.
    }
}

function layoutParam()
{
    const search = globalThis.location?.search ?? '';
    return new URLSearchParams(search).get(persist.ignoreParam);
}

function asksForFreshLayout()
{
    return layoutParam() !== null;
}

function snapshot()
{
    return {
        ...PanelsLayoutJson(GetPanels(), GetZoneFit(), GetFoldedKeys()),
        [persist.sectionsKey]: SnapshotSectionsUi(),
    };
}

/** Writes the dock's layout now. */
export function SavePanelsNow()
{
    clearTimeout(timer.id);
    timer.id = null;
    writeStored(snapshot());
}

function scheduleSave()
{
    if (timer.id !== null)
    {
        return;
    }
    timer.id = setTimeout(SavePanelsNow, persist.saveDelayMs);
}

/** Puts the stored layout back, unless the page asks to start fresh; true when it did. */
export function RestoreSavedPanels()
{
    const saved = readStored();
    if (!saved || asksForFreshLayout())
    {
        return false;
    }
    const layout = ApplyPanelsLayout(saved, GetZoneFit());
    if (!layout.panels)
    {
        return false;
    }
    SetPanels(layout.panels);
    SetZoneFit(layout.zoneFit);
    SetFoldedKeys(layout.foldedKeys);
    RestoreSectionsUi(saved[persist.sectionsKey]);
    return true;
}

/** Starts the dock from the stored layout, else from the layout the page names (or Default). */
export function StartPanels()
{
    if (RestoreSavedPanels())
    {
        return;
    }
    const named = layoutParam();
    const layout = BuiltInLayoutNamed(named);
    SetPanels(FreshPanels(named));
    SetLayoutName(layout?.name ?? null);
}

/** Saves after every change to the dock; returns the function that stops it. */
export function InstallPanelsPersist()
{
    const unsubscribe = Subscribe(scheduleSave);
    globalThis.addEventListener?.(DomEvent.PageHide, SavePanelsNow);
    return () =>
    {
        unsubscribe();
        globalThis.removeEventListener?.(DomEvent.PageHide, SavePanelsNow);
    };
}

/** Saves the section orders and sizes soon; the sections call it when one changes. */
export function SectionsUiChanged()
{
    scheduleSave();
}
