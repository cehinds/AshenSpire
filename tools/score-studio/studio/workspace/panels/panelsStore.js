// The one owner of the workspace panels' mutable state. No other module changes it directly.
//
// Store API
//   Panels (the tree, zones, floats, sizes, tabs, well; see config/layouts.json defaultPanels)
//     GetPanels()              the live panels, read only
//     MutatePanels(mutator)    mutator(panels) changes them through the pure model functions;
//                              floats it removed are remembered, listeners are told once;
//                              returns what the mutator returned
//     SetPanels(panels)        replaces them (a loaded or applied layout)
//     ResetPanels()            back to config/layouts.json defaultPanels
//     SnapshotPanels()         a deep copy, for saved layouts and undo
//   Zone fit (config/zoneFit.json zoneFit, which a loaded layout may override)
//     GetZoneFit(), SetZoneFit(zoneFit)
//   Layout UI (the layout fields of the mockup's ui)
//     IsFolded(key), SetFolded(key, folded), GetFoldedKeys(), SetFoldedKeys(keys),
//     ClearFoldedWithPrefix(prefix)
//     GetFlyout() {zone, tab}, SetFlyout(zone, tab), SetFlyoutTab(tab)
//     GetFloatMax(), SetFloatMax(id), GetLastFloat(id)
//     GetWellPinned(), SetWellPinned(ids), GetGroupPinned(), SetGroupPinned(ids)
//     GetLayoutName() (null is the default layout), SetLayoutName(name),
//     GetSavedLayouts(), SetSavedLayouts(layouts),
//     GetDefaultLayoutKey() (null is the built-in default), SetDefaultLayoutKey(key)
//   Changes
//     Subscribe(listener)      listener(topic) after every change; returns the unsubscribe
//     PanelsTopics             Panels, ZoneFit and Ui, the topic a listener is told
//   Tests
//     ResetPanelsStore()       defaults for everything, listeners kept
import {
    ClonePlain,
    LayoutConfig,
    ZoneFitConfig,
} from './panelsShared.js';

export const PanelsTopics = Object.freeze(
    {
        Panels: 'panels',
        ZoneFit: 'zoneFit',
        Ui: 'ui',
    },
);

const listeners = new Set();
let panels = null;
let zoneFit = null;
let ui = null;

function newUi()
{
    return {
        folded: new Set(),
        flyout: null,
        flyoutTab: null,
        floatMax: null,
        lastFloat: {},
        wellPinned: [],
        groupPinned: [],
        layoutName: null,
        savedLayouts: [],
        defaultLayoutKey: null,
    };
}

function defaultPanels()
{
    return ClonePlain(LayoutConfig.defaultPanels);
}

function notify(topic)
{
    [...listeners].forEach((listener) => listener(topic));
}

function floatRects()
{
    return Object.fromEntries(
        Object.entries(panels.floats).map(([id, rect]) => [id, { ...rect }]),
    );
}

function rememberRemovedFloats(before)
{
    Object.entries(before).forEach(([id, rect]) =>
    {
        if (!(id in panels.floats))
        {
            ui.lastFloat[id] = rect;
        }
    });
    if (ui.floatMax !== null && !(ui.floatMax in panels.floats))
    {
        ui.floatMax = null;
    }
}

function updateUi(change)
{
    change();
    notify(PanelsTopics.Ui);
}

/** Tells the listener the topic of every change; returns the function that stops it. */
export function Subscribe(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function GetPanels()
{
    return panels;
}

export function SetPanels(next)
{
    panels = next;
    notify(PanelsTopics.Panels);
}

export function ResetPanels()
{
    SetPanels(defaultPanels());
}

export function SnapshotPanels()
{
    return ClonePlain(panels);
}

export function MutatePanels(mutator)
{
    const before = floatRects();
    const result = mutator(panels);
    rememberRemovedFloats(before);
    notify(PanelsTopics.Panels);
    return result;
}

export function GetZoneFit()
{
    return zoneFit;
}

export function SetZoneFit(next)
{
    zoneFit = next;
    notify(PanelsTopics.ZoneFit);
}

export function IsFolded(key)
{
    return ui.folded.has(key);
}

export function SetFolded(key, folded)
{
    updateUi(() =>
    {
        if (folded)
        {
            ui.folded.add(key);
            return;
        }
        ui.folded.delete(key);
    });
}

export function GetFoldedKeys()
{
    return [...ui.folded];
}

export function SetFoldedKeys(keys)
{
    updateUi(() =>
    {
        ui.folded = new Set(keys);
    });
}

export function ClearFoldedWithPrefix(prefix)
{
    updateUi(() =>
    {
        ui.folded = new Set([...ui.folded].filter((key) => !key.startsWith(prefix)));
    });
}

export function GetFlyout()
{
    return { zone: ui.flyout, tab: ui.flyoutTab };
}

export function SetFlyout(zone, tab)
{
    updateUi(() =>
    {
        ui.flyout = zone ?? null;
        if (zone && tab)
        {
            ui.flyoutTab = tab;
        }
    });
}

export function SetFlyoutTab(tab)
{
    updateUi(() =>
    {
        ui.flyoutTab = tab;
    });
}

export function GetFloatMax()
{
    return ui.floatMax;
}

export function SetFloatMax(id)
{
    updateUi(() =>
    {
        ui.floatMax = id ?? null;
    });
}

/** The rect a pane last floated at, or undefined when it never did. */
export function GetLastFloat(id)
{
    const rect = ui.lastFloat[id];
    return rect
        ? { ...rect }
        : undefined;
}

export function GetWellPinned()
{
    return [...ui.wellPinned];
}

export function SetWellPinned(ids)
{
    updateUi(() =>
    {
        ui.wellPinned = [...ids];
    });
}

export function GetGroupPinned()
{
    return [...ui.groupPinned];
}

export function SetGroupPinned(ids)
{
    updateUi(() =>
    {
        ui.groupPinned = [...ids];
    });
}

export function GetLayoutName()
{
    return ui.layoutName;
}

export function SetLayoutName(name)
{
    updateUi(() =>
    {
        ui.layoutName = name;
    });
}

export function GetSavedLayouts()
{
    return ui.savedLayouts;
}

export function SetSavedLayouts(layouts)
{
    updateUi(() =>
    {
        ui.savedLayouts = [...layouts];
    });
}

export function GetDefaultLayoutKey()
{
    return ui.defaultLayoutKey;
}

export function SetDefaultLayoutKey(key)
{
    updateUi(() =>
    {
        ui.defaultLayoutKey = key ?? null;
    });
}

export function ResetPanelsStore()
{
    panels = defaultPanels();
    zoneFit = ClonePlain(ZoneFitConfig.zoneFit);
    ui = newUi();
}

ResetPanelsStore();
