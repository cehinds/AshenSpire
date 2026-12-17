// Keeps the dock in this browser: where the panes sit, which sections are folded and how each
// pane's sections are ordered and sized. A reload brings them back; ?layout=... starts fresh.
import persist from '../config/panelsPersist.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import {
    ApplyPanelsLayout,
    PanelsLayoutJson,
} from './panelsLayoutsModel.js';
import { FreshStartSafely } from './panelsLayoutStart.js';
import {
    RestoreLayoutLibrary,
    SaveLayoutLibrary,
} from './panelsLayoutPersist.js';
import { RestoreSectionsUi, SnapshotSectionsUi } from './panelsSectionsModel.js';
import {
    ReadStored,
    WriteStored,
} from './panelsStorage.js';
import {
    GetDefaultLayoutKey,
    GetFoldedKeys,
    GetLayoutName,
    GetPanels,
    GetSavedLayouts,
    GetZoneFit,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
    SetZoneFit,
    Subscribe,
} from './panelsStore.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${persist.storageSuffix}`;
const timer = { id: null };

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
        [persist.layoutNameKey]: GetLayoutName(),
        [persist.sectionsKey]: SnapshotSectionsUi(),
    };
}

/** Writes the dock's layout now. */
export function SavePanelsNow()
{
    clearTimeout(timer.id);
    timer.id = null;
    WriteStored(STORAGE_KEY, snapshot());
    SaveLayoutLibrary();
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
    const saved = ReadStored(STORAGE_KEY);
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
    SetLayoutName(saved[persist.layoutNameKey] ?? null);
    RestoreSectionsUi(saved[persist.sectionsKey]);
    return true;
}

/** Starts the dock from the stored layout, else from the layout the page names (or Default). */
export function StartPanels()
{
    RestoreLayoutLibrary();
    if (RestoreSavedPanels())
    {
        return;
    }
    const fresh = FreshStartSafely(
        layoutParam(),
        GetSavedLayouts(),
        GetDefaultLayoutKey(),
    );
    const { bottom } = fresh.panels.zones;
    const builtIn = !layoutParam() && !GetDefaultLayoutKey();
    if (builtIn && persist.foldDiagnostics && bottom.length
        && bottom.every(id => persist.diagnosticPanes.includes(id)))
    {
        fresh.panels.autoHide.bottom = true;
    }
    SetPanels(fresh.panels);
    SetFoldedKeys(fresh.foldedKeys);
    SetLayoutName(fresh.name);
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
