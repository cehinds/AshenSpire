// Boots the dock workspace: decides whether it is on, builds a pane for each registry entry,
// loads or defaults the layout, draws it in place of the Studio's panel row, saves every change,
// and keeps the hidden Studio tab buttons and the dock's active tabs in step. Crossing the
// narrow breakpoint tears the dock down to the old layout and back.
import workspace from './dockWorkspace.json' with { type: 'json' };
import registry from './dockPanes.json' with { type: 'json' };
import layoutsConfig from './dockLayouts.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { DockLayout } from './dockLayout.js';
import { DockActions } from './dockActions.js';
import { DockDragController } from './dockDrag.js';
import { FlyoutState } from './dockFlyout.js';
import {
    AttachDockMenus,
    CreateWindowPanesList,
} from './dockMenus.js';
import { DockRenderer } from './dockRenderer.js';
import { FirstGroupInZone } from './dockTree.js';
import { CreatePane } from './studioPane.js';
import { StudioText } from '../../studioText.js';

const DOM = workspace.dom;
const ZONES = workspace.zones;
const CLASS_ATTRIBUTE = 'class';
const CHANGE_EVENT = 'change';

/** The roles adapters ask for: `DockHostForRole(DockRoles.deployLists)`. */
export const DockRoles = workspace.roles;

let current = null;
const modeListeners = [];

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
        this.flyout = new FlyoutState();
        this.observer = null;
        this.windowList = null;
        this.unbinders = [];
    }

    Build()
    {
        if (this.isBuilt)
        {
            return;
        }
        document.body.classList.add(DOM.bodyClass);
        this.#createPanes();
        this.layout = this.#loadLayout();
        this.#createParts();
        document.querySelector(DOM.hostSelector).append(this.renderer.Root);
        this.isBuilt = true;
        this.#refresh();
        this.#observeTabs();
        this.#syncStudioToCentre();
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
        this.observer?.disconnect();
        this.unbinders.forEach((unbind) => unbind());
        this.unbinders = [];
        this.windowList.Clear();
        this.isBuilt = false;
        for (const { node, placeholder } of this.mounts)
        {
            placeholder.replaceWith(node);
        }
        this.mounts = [];
        notifyMode(false);
        this.renderer.Root.remove();
        document.body.classList.remove(DOM.bodyClass);
        this.#clickActiveStudioTab();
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
        const found = Object.entries(registry.panes).find(([, entry]) => entry.role === role);
        return found?.[0] ?? null;
    }

    /** Brings a pane into view: shown if it was closed, slid out if auto hidden, and active. */
    Reveal(paneId)
    {
        if (this.isBuilt)
        {
            this.actions.Reveal(paneId);
        }
    }

    #createPanes()
    {
        const actions = {
            onPin: (paneId) => this.actions.TogglePin(paneId),
            onClose: (paneId) => this.actions.Close(paneId),
        };
        for (const paneId of Object.keys(registry.panes))
        {
            const entry = ResolvePane(registry, paneId);
            const pane = CreatePane(entry, {
                text: this.text,
                actions,
            });
            this.#mountExisting(pane, entry.mount);
            this.panes.set(paneId, pane);
        }
    }

    // The renderer, the actions on it, drag, menus and the Window menu list.
    #createParts()
    {
        const host = {
            layout: this.layout,
            registry,
            panes: this.panes,
            flyout: this.flyout,
            Renderer: () => this.renderer,
            Refresh: () => this.#refresh(),
            ClickTab: (paneId) => this.#clickTab(paneId),
        };
        this.actions = new DockActions(host);
        this.renderer = new DockRenderer({
            layout: this.layout,
            panes: this.panes,
            text: this.text,
            flyout: this.flyout,
            handlers: {
                onActivatePane: (paneId) => this.actions.Activate(paneId),
                onEdgeClick: (zone, paneId) => this.actions.EdgeClick(zone, paneId),
                onCloseFloat: (floatId) => this.actions.CloseFloat(floatId),
                onChange: () => this.#save(),
            },
        });
        new DockDragController({
            renderer: this.renderer,
            layout: this.layout,
            panes: this.panes,
            handlers: {
                onDrop: (source, target) => this.actions.Drop(source, target),
                onFloatMoved: () => this.#save(),
            },
        }).Attach();
        const menuHost = {
            panes: this.panes,
            layout: this.layout,
            actions: this.actions,
        };
        this.unbinders.push(AttachDockMenus({
            root: this.renderer.Root,
            host: menuHost,
            text: this.text,
        }));
        this.windowList = CreateWindowPanesList({
            host: menuHost,
            text: this.text,
        });
        this.unbinders.push(this.#dismissFlyoutOutside());
    }

    // A press outside the flyout, or Escape, slides it back.
    #dismissFlyoutOutside()
    {
        const onPress = (event) =>
        {
            const zone = this.flyout.Zone;
            const isInside = zone && (this.renderer.ZoneElement(zone).contains(event.target)
                || this.renderer.EdgeElement(zone).contains(event.target));
            if (this.flyout.IsOpen && !isInside)
            {
                this.actions.CloseFlyout();
            }
        };
        const onKey = (event) =>
        {
            if (workspace.flyout.closeKeys.includes(event.key))
            {
                this.actions.CloseFlyout();
            }
        };
        document.addEventListener(DOM.events.pointerDown, onPress, true);
        document.addEventListener(DOM.events.keyDown, onKey, true);
        return () =>
        {
            document.removeEventListener(DOM.events.pointerDown, onPress, true);
            document.removeEventListener(DOM.events.keyDown, onKey, true);
        };
    }

    // A placeholder keeps the panel's old place so a teardown can put it back.
    #mountExisting(pane, selector)
    {
        const node = document.querySelector(selector);
        if (!node)
        {
            return;
        }
        const placeholder = document.createElement(DOM.tags.block);
        placeholder.hidden = true;
        node.replaceWith(placeholder);
        pane.Mount(node);
        this.mounts.push({
            node,
            placeholder,
        });
    }

    #loadLayout()
    {
        const stored = readStoredLayout(this.storage);
        return stored
            ? DockLayout.FromJSON(stored, registry)
            : DockLayout.FromConfig(layoutsConfig, workspace.defaultLayout, registry);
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
    }

    #tabButton(tab)
    {
        const selector = DOM.tabButtonSelector.replace(DOM.tabToken, tab);
        return document.querySelector(selector);
    }

    // The hidden Studio tab button keeps running openTab, so no tab logic is copied here.
    #clickTab(paneId)
    {
        const tab = registry.panes[paneId]?.tab;
        if (tab)
        {
            this.#tabButton(tab)?.click();
        }
    }

    #activeStudioTab()
    {
        const selector = `${DOM.tabButtonsSelector}.${DOM.activeTabClass}`;
        return document.querySelector(selector);
    }

    // Studio starts on one tab; the saved layout may have another centre pane active.
    #syncStudioToCentre()
    {
        const group = FirstGroupInZone(this.layout, ZONES.center);
        const tab = registry.panes[group?.active]?.tab;
        const studioTab = this.#activeStudioTab()?.dataset[DOM.tabDatasetName];
        if (tab && tab !== studioTab)
        {
            this.#tabButton(tab)?.click();
        }
    }

    // After a teardown the panels' own active flags are stale; opening the tab again fixes them.
    #clickActiveStudioTab()
    {
        this.#activeStudioTab()?.click();
    }

    #paneForTab(tab)
    {
        const found = Object.entries(registry.panes).find(([, entry]) => entry.tab === tab);
        return found?.[0] ?? null;
    }

    // Studio switches tabs itself (menus, shortcuts); the dock follows its active tab button.
    #observeTabs()
    {
        if (typeof MutationObserver !== 'function')
        {
            return;
        }
        this.observer = new MutationObserver(() => this.#syncActiveTab());
        for (const button of document.querySelectorAll(DOM.tabButtonsSelector))
        {
            this.observer.observe(button, {
                attributes: true,
                attributeFilter: [CLASS_ATTRIBUTE],
            });
        }
    }

    #syncActiveTab()
    {
        if (!this.isBuilt)
        {
            return;
        }
        const tab = this.#activeStudioTab()?.dataset[DOM.tabDatasetName];
        const paneId = this.#paneForTab(tab);
        if (!paneId || this.layout.FindGroup(paneId)?.active === paneId)
        {
            return;
        }
        this.layout.Activate(paneId);
        this.#refresh();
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
