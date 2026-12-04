// Keeps the dock and Studio's hidden tab buttons in step: a dock tab presses the Studio button
// so openTab runs, and a tab Studio opens itself (a menu, a shortcut) moves the dock to it.
import workspace from './dockWorkspace.json' with { type: 'json' };
import registry from './dockPanes.json' with { type: 'json' };
import { FirstGroupInZone } from './dockTree.js';

const DOM = workspace.dom;
const ZONES = workspace.zones;
const CLASS_ATTRIBUTE = 'class';

function paneForTab(tab)
{
    const found = Object.entries(registry.panes).find(([, entry]) => entry.tab === tab);
    return found?.[0] ?? null;
}

function tabButton(tab)
{
    const selector = DOM.tabButtonSelector.replace(DOM.tabToken, tab);
    return document.querySelector(selector);
}

function activeStudioTab()
{
    return document.querySelector(`${DOM.tabButtonsSelector}.${DOM.activeTabClass}`);
}

export class StudioTabSync
{
    /** host: { layout, actions, IsBuilt(), Refresh() }. */
    constructor(host)
    {
        this.host = host;
        this.observer = null;
    }

    // The hidden Studio tab button keeps running openTab, so no tab logic is copied here.
    ClickTab(paneId)
    {
        const tab = registry.panes[paneId]?.tab;
        if (tab)
        {
            tabButton(tab)?.click();
        }
    }

    // Studio starts on one tab; the saved layout may have another centre pane active.
    SyncToCentre()
    {
        const group = FirstGroupInZone(this.host.layout, ZONES.center);
        const tab = registry.panes[group?.active]?.tab;
        const studioTab = activeStudioTab()?.dataset[DOM.tabDatasetName];
        if (tab && tab !== studioTab)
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

    // A closed pane is shown again; an open one only becomes the active tab.
    #followStudio()
    {
        if (!this.host.IsBuilt())
        {
            return;
        }
        const layout = this.host.layout;
        const tab = activeStudioTab()?.dataset[DOM.tabDatasetName];
        const paneId = paneForTab(tab);
        if (!paneId)
        {
            return;
        }
        if (layout.IsHidden(paneId))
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
