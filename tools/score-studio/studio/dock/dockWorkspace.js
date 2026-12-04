// Boots the dock workspace: decides whether it is on, builds a pane for each registry entry,
// loads or defaults the layout, draws it in place of the Studio's panel row, saves every change,
// and keeps the hidden Studio tab buttons and the dock's active tabs in step. Crossing the
// narrow breakpoint tears the dock down to the old layout and back.
import workspace from './dockWorkspace.json' with { type: 'json' };
import registry from './dockPanes.json' with { type: 'json' };
import layoutsConfig from './dockLayouts.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { DockLayout } from './dockLayout.js';
import { DockRenderer } from './dockRenderer.js';
import { FirstGroupInZone } from './dockTree.js';
import { CreatePane } from './studioPane.js';
import { StudioText } from '../../studioText.js';

const DOM = workspace.dom;
const SIDE_ZONES = workspace.sideZones;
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
        this.observer = null;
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
        this.renderer = new DockRenderer({
            layout: this.layout,
            panes: this.panes,
            text: this.text,
            handlers: {
                onActivatePane: (paneId) => this.#activatePane(paneId),
                onEdgeClick: (zone) => this.#unpinZone(zone),
                onChange: () => this.#save(),
            },
        });
        document.querySelector(DOM.hostSelector).append(this.renderer.Root);
        this.renderer.Render();
        this.isBuilt = true;
        this.#observeTabs();
        this.#syncStudioToCentre();
        this.#save();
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

    /** Brings a pane into view: shown if it was closed, out of auto hide, and the active tab. */
    Reveal(paneId)
    {
        if (!this.isBuilt)
        {
            return;
        }
        if (this.layout.IsHidden(paneId))
        {
            this.layout.Show(paneId);
        }
        const zone = this.#zoneOfPane(paneId);
        if (SIDE_ZONES.includes(zone))
        {
            this.layout.SetAutoHide(zone, false);
        }
        this.layout.Activate(paneId);
        this.#change();
    }

    #createPanes()
    {
        const actions = {
            onPin: (paneId) => this.#togglePin(paneId),
            onClose: (paneId) => this.#close(paneId),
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

    #change()
    {
        this.renderer.Render();
        this.#save();
    }

    #zoneOfPane(paneId)
    {
        const group = this.layout.FindGroup(paneId);
        return group
            ? this.layout.ZoneOf(group.id)
            : null;
    }

    #togglePin(paneId)
    {
        const zone = this.#zoneOfPane(paneId);
        if (SIDE_ZONES.includes(zone))
        {
            this.layout.SetAutoHide(zone, !this.layout.autoHide[zone]);
            this.#change();
        }
    }

    // Step 3 opens an edge strip's pane as an overlay; until then a click pins the zone back.
    #unpinZone(zone)
    {
        this.layout.SetAutoHide(zone, false);
        this.#change();
    }

    #close(paneId)
    {
        this.layout.Hide(paneId);
        this.#change();
    }

    #activatePane(paneId)
    {
        this.layout.Activate(paneId);
        this.#change();
        this.#clickTab(paneId);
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
        this.#change();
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
