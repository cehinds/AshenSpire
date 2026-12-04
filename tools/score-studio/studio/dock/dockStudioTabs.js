// Keeps the dock and Studio's hidden tab buttons in step: a dock tab presses the Studio button
// so openTab runs, and a tab Studio opens itself (a menu, a shortcut) moves the dock to it.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    FirstGroupInZone,
    GroupIdsUnder,
    RootIds,
} from './dockTree.js';

const DOM = workspace.dom;
const ZONES = workspace.zones;
const CLASS_ATTRIBUTE = 'class';
const SHOWN_ZONES = [
    ZONES.center,
    ...workspace.sideZones,
];

function tabButton(tab)
{
    const selector = DOM.tabButtonSelector.replace(DOM.tabToken, tab);
    return document.querySelector(selector);
}

// The groups on screen: every pinned zone and every floating window.
function shownGroupIds(layout)
{
    const zoneRoots = SHOWN_ZONES
        .filter((zone) => !layout.autoHide[zone])
        .flatMap((zone) => RootIds(layout, zone));
    return [
        ...zoneRoots,
        ...Object.keys(layout.floats),
    ].flatMap((id) => GroupIdsUnder(layout, id));
}

function activeStudioTab()
{
    return document.querySelector(`${DOM.tabButtonsSelector}.${DOM.activeTabClass}`);
}

export class StudioTabSync
{
    /** host: { layout, registry, actions, flyout, IsBuilt(), Refresh() }. */
    constructor(host)
    {
        this.host = host;
        this.observer = null;
    }

    #paneForTab(tab)
    {
        const entries = Object.entries(this.host.registry.panes);
        const found = entries.find(([, entry]) => entry.tab === tab);
        return found?.[0] ?? null;
    }

    // The hidden Studio tab button keeps running openTab, so no tab logic is copied here.
    ClickTab(paneId)
    {
        const tab = this.host.registry.panes[paneId]?.tab;
        if (tab)
        {
            tabButton(tab)?.click();
        }
    }

    // Every document on screen starts its content (Play, Sandbox, Effects); the centre's front
    // tab is pressed last so Studio keeps it as the active one.
    SyncShown()
    {
        const layout = this.host.layout;
        const focused = FirstGroupInZone(layout, ZONES.center)?.active;
        const others = shownGroupIds(layout)
            .map((groupId) => layout.nodes[groupId].active)
            .filter((paneId) => this.host.registry.panes[paneId]?.tab && paneId !== focused);
        others.forEach((paneId) => this.ClickTab(paneId));
        const tab = this.host.registry.panes[focused]?.tab;
        const studioTab = activeStudioTab()?.dataset[DOM.tabDatasetName];
        if (tab && (others.length || tab !== studioTab))
        {
            tabButton(tab)?.click();
        }
    }

    // After a teardown the panels' own active flags are stale; opening the tab again fixes them.
    ClickActive()
    {
        activeStudioTab()?.click();
    }

    Observe()
    {
        if (typeof MutationObserver !== 'function')
        {
            return;
        }
        this.observer = new MutationObserver(() => this.#followStudio());
        for (const button of document.querySelectorAll(DOM.tabButtonsSelector))
        {
            this.observer.observe(button, {
                attributes: true,
                attributeFilter: [CLASS_ATTRIBUTE],
            });
        }
    }

    Disconnect()
    {
        this.observer?.disconnect();
    }

    // A pane in an auto-hidden zone is out of sight unless its flyout is the one open.
    #inClosedAutoHide(paneId)
    {
        const zone = this.host.actions.ZoneOfPane(paneId);
        const flyout = this.host.flyout;
        const showing = flyout.IsOpen && flyout.PaneId === paneId;
        return workspace.sideZones.includes(zone) && this.host.layout.autoHide[zone] && !showing;
    }

    // A closed or auto-hidden pane is brought into view; an open one only becomes the active tab.
    #followStudio()
    {
        if (!this.host.IsBuilt())
        {
            return;
        }
        const layout = this.host.layout;
        const tab = activeStudioTab()?.dataset[DOM.tabDatasetName];
        const paneId = this.#paneForTab(tab);
        if (!paneId)
        {
            return;
        }
        if (layout.IsHidden(paneId) || this.#inClosedAutoHide(paneId))
        {
            this.host.actions.Reveal(paneId);
            return;
        }
        if (layout.FindGroup(paneId)?.active !== paneId)
        {
            layout.Activate(paneId);
            this.host.Refresh();
        }
    }
}
