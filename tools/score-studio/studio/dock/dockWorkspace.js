// Boots the dock workspace: decides whether it is on, builds a pane for each registry entry,
// loads or defaults the layout, draws it in place of the Studio's panel row, saves every change,
// and keeps the hidden Studio tab buttons and the dock's active tabs in step. Crossing the
// narrow breakpoint tears the dock down to the old layout and back.
import workspace from './dockWorkspace.json' with { type: 'json' };
import paneFamilies from './dockPanes.json' with { type: 'json' };
import { BuildDockRegistry } from './dockRegistry.js';
import {
    OnFeaturesChanged,
    ResolvedFeatures,
} from '../features/featureRegistry.js';
import layoutsConfig from './dockLayouts.json' with { type: 'json' };
import { DockLayout } from './dockLayout.js';
import { DockLayoutBook } from './dockLayoutBook.js';
import { CreateLayoutManager } from './dockLayoutWiring.js';
import {
    BindSectionTearOff,
    SectionTearer,
} from './dockSections.js';
import { FlyoutState } from './dockFlyout.js';
import {
    CreatePanes,
    CreateParts,
} from './dockParts.js';
import { ApplyFeatures } from './dockFeatureSync.js';
import { StudioTabSync } from './dockStudioTabs.js';
import { StudioText } from '../../studioText.js';

const DOM = workspace.dom;
const CHANGE_EVENT = 'change';

/** The roles adapters ask for: `DockHostForRole(DockRoles.deployLists)`. */
export const DockRoles = workspace.roles;

let current = null;
const modeListeners = [];
const paneListeners = [];

/** True when the query string or dockWorkspace.json asks for the dock workspace. */
export function IsDockRequested(search = '', config = workspace)
{
    const flag = config.queryFlag;
    return config.enabled || new URLSearchParams(search).get(flag.name) === flag.value;
}

/** True when the dock is asked for and the window is not in the narrow layout. */
export function ShouldUseDockWorkspace({
    search = '',
    isNarrow = false,
    config = workspace,
})
{
    return IsDockRequested(search, config) && !isNarrow;
}

function readStoredLayout(storage)
{
    try
    {
        const stored = JSON.parse(storage?.getItem(workspace.storageKey));
        return stored?.version === workspace.version
            ? stored
            : null;
    }
    catch
    {
        return null;
    }
}

function notifyMode(isOn)
{
    modeListeners.forEach((listener) => listener(isOn));
}

function notifyPanes()
{
    paneListeners.forEach((listener) => listener());
}

class DockWorkspace
{
    constructor({ storage, text = StudioText })
    {
        this.storage = storage;
        this.text = text;
        this.isBuilt = false;
        this.panes = new Map();
        this.mounts = [];
        this.layout = null;
        this.renderer = null;
        this.actions = null;
        this.tabs = null;
        this.windowList = null;
        this.registry = null;
        this.book = null;
        this.layoutManager = null;
        this.layoutsList = null;
        this.sections = null;
        this.flyout = new FlyoutState();
        this.unbinders = [];
    }

    Build()
    {
        if (this.isBuilt)
        {
            return;
        }
        document.body.classList.add(DOM.bodyClass);
        this.registry = BuildDockRegistry(paneFamilies.families, ResolvedFeatures());
        const created = CreatePanes({
            registry: this.registry,
            text: this.text,
            getActions: () => this.actions,
        });
        this.panes = created.panes;
        this.mounts = created.mounts;
        this.book = new DockLayoutBook({
            storage: this.storage,
            registry: this.registry,
            layoutsConfig,
        });
        this.layout = this.#loadLayout();
        this.#createParts();
        document.querySelector(DOM.hostSelector).append(this.renderer.Root);
        this.isBuilt = true;
        this.#refresh();
        this.tabs.Observe();
        this.tabs.SyncShown();
        notifyMode(true);
    }

    // Puts every Studio panel back where it was and hands the Properties and Deploy panes back.
    Teardown()
    {
        if (!this.isBuilt)
        {
            return;
        }
        this.#save();
        this.tabs.Disconnect();
        this.unbinders.forEach((unbind) => unbind());
        this.unbinders = [];
        this.windowList.Clear();
        this.layoutsList.Clear();
        this.isBuilt = false;
        for (const { node, placeholder } of this.mounts)
        {
            placeholder.replaceWith(node);
        }
        this.mounts = [];
        notifyMode(false);
        notifyPanes();
        this.renderer.Root.remove();
        document.body.classList.remove(DOM.bodyClass);
        this.tabs.ClickActive();
        this.panes = new Map();
        this.renderer = null;
        this.flyout.Close();
    }

    /** The body element of a pane, where a Studio part is mounted; null when not built. */
    HostFor(paneId)
    {
        return this.isBuilt
            ? this.panes.get(paneId)?.Body ?? null
            : null;
    }

    /** The pane id that has this role, or null. */
    PaneIdForRole(role)
    {
        const found = Object.entries(this.registry.panes).find(([, entry]) => entry.role === role);
        return found?.[0] ?? null;
    }

    /** Applies the Nth layout of the Layouts menu; false when there is none or the dock is off. */
    ApplyLayoutNumber(number)
    {
        return this.isBuilt && this.layoutManager.ApplyNumber(number);
    }

    /** Brings a pane into view: shown if it was closed, slid out if auto hidden, and active. */
    Reveal(paneId)
    {
        if (this.isBuilt)
        {
            this.actions.Reveal(paneId);
        }
    }

    // The renderer and what acts on it, then the Studio tab sync and the window resize clamp.
    #createParts()
    {
        const parts = CreateParts({
            registry: this.registry,
            layout: this.layout,
            panes: this.panes,
            text: this.text,
            flyout: this.flyout,
            Save: () => this.#save(),
            Refresh: () => this.#refresh(),
            ClickTab: (paneId) => this.tabs.ClickTab(paneId),
            Sections: () => this.sections,
        });
        this.actions = parts.actions;
        this.renderer = parts.renderer;
        this.windowList = parts.windowList;
        this.unbinders = [
            ...parts.unbinders,
            this.#redrawFloatsOnResize(),
            OnFeaturesChanged(() => ApplyFeatures(this)),
        ];
        this.tabs = new StudioTabSync({
            layout: this.layout,
            registry: this.registry,
            actions: this.actions,
            IsBuilt: () => this.isBuilt,
            Refresh: () => this.#refresh(),
        });
        this.#createLayoutManager();
        this.#createSections();
    }

    // Sections torn off a pane get panes of their own; the layout remembers which.
    #createSections()
    {
        this.sections = new SectionTearer({
            layout: this.layout,
            panes: this.panes,
            mounts: this.mounts,
            text: this.text,
            paneActions: {
                onPin: (paneId) => this.actions.TogglePin(paneId),
                onClose: (paneId) => this.actions.Close(paneId),
            },
        });
        this.sections.Restore();
        this.unbinders.push(BindSectionTearOff(this.actions));
    }

    // Named layouts: applying one adopts it in place, then redraws and opens the shown tabs.
    #createLayoutManager()
    {
        const made = CreateLayoutManager({
            book: this.book,
            getLayout: () => this.layout,
            text: this.text,
            onApplied: () =>
            {
                this.#refresh();
                this.tabs.SyncShown();
            },
        });
        this.layoutManager = made.manager;
        this.layoutsList = made.list;
    }

    /** Redraws, saves and updates the menus; the feature sync calls it. */
    Refresh()
    {
        this.#refresh();
    }

    /** Tells the adapters to place their content again; the feature sync calls it. */
    AnnounceMode()
    {
        notifyMode(true);
    }

    // Floats are drawn on screen when the window shrinks; their saved rect is left alone.
    #redrawFloatsOnResize()
    {
        const onResize = () => this.renderer.floatLayer.Redraw();
        window.addEventListener(DOM.events.resize, onResize);
        return () => window.removeEventListener(DOM.events.resize, onResize);
    }

    #loadLayout()
    {
        const stored = readStoredLayout(this.storage);
        if (stored)
        {
            return DockLayout.FromJSON(stored, this.registry);
        }
        return this.book.Load(this.book.CurrentName)
            ?? DockLayout.FromConfig(layoutsConfig, workspace.defaultLayout, this.registry);
    }

    #save()
    {
        try
        {
            this.storage?.setItem(workspace.storageKey, JSON.stringify(this.layout.ToJSON()));
        }
        catch
        {
            // Storage is optional; the layout still works for this session.
        }
    }

    // Closes a flyout that no longer fits, redraws, saves and updates the Window menu list.
    #refresh()
    {
        this.flyout.Validate((zone, paneId) =>
        {
            return this.layout.autoHide[zone] && this.actions.ZoneOfPane(paneId) === zone;
        });
        this.renderer.Render();
        this.#save();
        this.windowList.Refresh();
        this.layoutsList?.Refresh();
        notifyPanes();
    }
}

function defaultStorage()
{
    try
    {
        return globalThis.localStorage;
    }
    catch
    {
        return null;
    }
}

function watchNarrow(media)
{
    media?.addEventListener?.(CHANGE_EVENT, (event) =>
    {
        if (event.matches)
        {
            current.Teardown();
            return;
        }
        current.Build();
    });
}

/**
 * Starts the workspace when it is asked for and the window is not narrow, and follows the
 * narrow media query after that. Returns the workspace, or null when the old layout stays.
 */
export function InitDockWorkspace(options = {})
{
    const search = options.search ?? globalThis.location?.search ?? '';
    if (!IsDockRequested(search))
    {
        return null;
    }
    const matchMedia = options.matchMedia ?? globalThis.matchMedia?.bind(globalThis);
    const media = options.narrowQuery
        ? matchMedia?.(options.narrowQuery)
        : null;
    current = new DockWorkspace({
        storage: options.storage ?? defaultStorage(),
        text: options.text,
    });
    if (!media?.matches)
    {
        current.Build();
    }
    watchNarrow(media);
    return current;
}

/** Calls the listener with true after the dock is built and false after it is torn down. */
export function OnDockModeChange(listener)
{
    modeListeners.push(listener);
}

/** True while the dock workspace is built. */
export function IsDockOn()
{
    return Boolean(current?.isBuilt);
}

/** True when the dock is on and this feature is shown as a pane of its own. */
export function IsFeaturePaneShown(paneId)
{
    return Boolean(current?.isBuilt && current.layout.FindGroup(paneId));
}

/** Calls the listener whenever the dock redraws, so the panes shown may have changed. */
export function OnDockPanesChanged(listener)
{
    paneListeners.push(listener);
}

/** The body element of the pane with this role when the dock is on, else null. */
export function DockHostForRole(role)
{
    const paneId = current?.PaneIdForRole(role);
    return paneId
        ? current.HostFor(paneId)
        : null;
}

/** Brings the pane with this role into view when the dock is on; returns whether it did. */
export function RevealRole(role)
{
    const paneId = current?.PaneIdForRole(role);
    if (!paneId || !current.isBuilt)
    {
        return false;
    }
    current.Reveal(paneId);
    return true;
}

/** Applies the Nth dock layout when the dock is on; false when it did nothing. */
export function ApplyDockLayoutNumber(number)
{
    return current?.ApplyLayoutNumber(number) ?? false;
}

/** The body element of a pane when the workspace is on, else null. */
export function DockHostFor(paneId)
{
    return current?.HostFor(paneId) ?? null;
}

/** Brings a pane into view when the workspace is on; returns whether it did. */
export function RevealPane(paneId)
{
    if (!current?.isBuilt)
    {
        return false;
    }
    current.Reveal(paneId);
    return true;
}
