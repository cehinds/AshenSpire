// Boots the dock workspace: decides whether it is on, builds a pane for each registry entry,
// loads or defaults the layout, draws it in place of the Studio's panel row, saves every change,
// and keeps the hidden Studio tab buttons and the dock's active tabs in step.
import workspace from './dockWorkspace.json' with { type: 'json' };
import registry from './dockPanes.json' with { type: 'json' };
import layoutsConfig from './dockLayouts.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import { DockLayout } from './dockLayout.js';
import { DockRenderer } from './dockRenderer.js';
import { CreatePane } from './studioPane.js';
import { StudioText } from '../../studioText.js';

const DOM = workspace.dom;
const SIDE_ZONES = workspace.sideZones;
const CLASS_ATTRIBUTE = 'class';

let current = null;

/** True when the flag (the query string or dockWorkspace.json) is on and the window is wide. */
export function ShouldUseDockWorkspace({
    search = '',
    width = Infinity,
    config = workspace,
})
{
    const flag = config.queryFlag;
    const isRequested = config.enabled
        || new URLSearchParams(search).get(flag.name) === flag.value;
    return isRequested && width >= config.minWidthPx;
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

class DockWorkspace
{
    constructor({ storage, text = StudioText })
    {
        this.storage = storage;
        this.text = text;
        this.panes = new Map();
        this.layout = null;
        this.renderer = null;
    }

    Start()
    {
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
        this.#observeTabs();
        this.#save();
    }

    /** The body element of a pane, where a Studio part is mounted; null for an unknown pane. */
    HostFor(paneId)
    {
        return this.panes.get(paneId)?.Body ?? null;
    }

    /** Brings a pane into view: shown if it was closed, out of auto hide, and the active tab. */
    Reveal(paneId)
    {
        if (this.layout.IsHidden(paneId))
        {
            this.layout.Show(paneId);
        }
        const group = this.layout.FindGroup(paneId);
        const zone = group
            ? this.layout.ZoneOf(group.id)
            : null;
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
            const node = document.querySelector(entry.mount);
            if (node)
            {
                pane.Mount(node);
            }
            this.panes.set(paneId, pane);
        }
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

    // The hidden Studio tab button keeps running openTab, so no tab logic is copied here.
    #clickTab(paneId)
    {
        const tab = registry.panes[paneId]?.tab;
        if (!tab)
        {
            return;
        }
        const selector = DOM.tabButtonSelector.replace(DOM.tabToken, tab);
        document.querySelector(selector)?.click();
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
        const observer = new MutationObserver(() => this.#syncActiveTab());
        for (const button of document.querySelectorAll(DOM.tabButtonsSelector))
        {
            observer.observe(button, {
                attributes: true,
                attributeFilter: [CLASS_ATTRIBUTE],
            });
        }
    }

    #syncActiveTab()
    {
        const selector = `${DOM.tabButtonsSelector}.${DOM.activeTabClass}`;
        const tab = document.querySelector(selector)?.dataset[DOM.tabDatasetName];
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

/** Starts the workspace when it is on; returns it, or null when the old layout stays. */
export function InitDockWorkspace(options = {})
{
    const deciding = {
        search: globalThis.location?.search ?? '',
        width: globalThis.innerWidth,
        ...options,
    };
    if (!ShouldUseDockWorkspace(deciding))
    {
        return null;
    }
    current = new DockWorkspace({
        storage: options.storage ?? defaultStorage(),
        text: options.text,
    });
    current.Start();
    return current;
}

/** The body element of a pane when the workspace is on, else null. */
export function DockHostFor(paneId)
{
    return current?.HostFor(paneId) ?? null;
}

/** Brings a pane into view when the workspace is on; returns whether it did. */
export function RevealPane(paneId)
{
    if (!current)
    {
        return false;
    }
    current.Reveal(paneId);
    return true;
}
