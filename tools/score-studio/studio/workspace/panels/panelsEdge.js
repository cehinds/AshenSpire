// A dock folded to its edge: the strip of edge tabs, the flyout that slides out when you point
// at a tab, and the timers that open and close it.
import render from '../config/panelsRender.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { KitFrame } from '../kit/kitHost.js';
import { OpenEdgeTab, RedockFromEdge } from './panelsActions.js';
import {
    IsNeverRendered,
    NodeFoldKey,
    TitleOf,
    WithFlyoutOverrides,
} from './panelsContext.js';
import { RenderNode } from './panelsNode.js';
import { ZonePin } from './panelsPins.js';
import {
    EdgeTabGroups,
    IsTabGroup,
    MembersOf,
    ShownEdgeTab,
    ZoneTabs,
} from './panelsQueries.js';
import { StudioText } from '../../../studioText.js';
import { Zones } from './panelsShared.js';
import {
    GetFlyout,
    GetPanels,
    GetZoneFit,
    SetFlyout,
} from './panelsStore.js';
import { MakeTab } from './panelsTabs.js';
import { PanelTabMenu } from './panelsTabMenus.js';
import { IsTabDragging } from './panelsDragState.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';

const {
    classes,
    components,
    dataKeys,
    selectors,
    cssVars,
    ids } = render;
const MENU_SELECTOR = '.menu';
let flyoutTimer = null;

function edgeTabTip(title)
{
    return StudioText('workspacePanels.tips.edgeTab', { title });
}

/** Opens a zone's flyout on a tab (or closes it when zone is null); nothing when unchanged. */
export function SetEdgeFlyout(zone, id)
{
    clearTimeout(flyoutTimer);
    const now = GetFlyout();
    const unchanged = now.zone === (zone ?? null) && (!id || now.tab === id);
    if (unchanged)
    {
        return;
    }
    SetFlyout(zone, id);
}

function edgeTabSpec(zone, id)
{
    const panels = GetPanels();
    const title = TitleOf(panels, id);
    const flyout = GetFlyout();
    const isShown = flyout.zone === zone && ShownEdgeTab(panels, zone, flyout.tab) === id;
    return {
        label: title,
        title: edgeTabTip(title),
        active: isShown,
        data: { [dataKeys.tab]: id },
        colorKey: `${render.tabColorKeys.panel}${id}`,
        onSelect: () => OpenEdgeTab(zone, id),
        menu: () => PanelTabMenu(id, {
            pin: () => RedockFromEdge(zone, id),
            pinned: false,
        }),
    };
}

function bindHoverOpen(tab, zone, id)
{
    let hoverTimer = null;
    tab.addEventListener(DomEvent.PointerEnter, (event) =>
    {
        // A pointer with a button down is dragging something, not asking for the flyout.
        if (IsTabDragging() || event.buttons)
        {
            return;
        }
        hoverTimer = setTimeout(() => SetEdgeFlyout(zone, id), GetZoneFit().hoverOpenMs);
    });
    tab.addEventListener(DomEvent.PointerLeave, () => clearTimeout(hoverTimer));
    tab.addEventListener(DomEvent.Click, () => clearTimeout(hoverTimer));
}

function edgeTab(zone, id)
{
    const tab = MakeTab(components.edgeTab, edgeTabSpec(zone, id));
    bindHoverOpen(tab, zone, id);
    RunPanelsHook(PanelsHooks.edgeTabDrawn, tab, id, zone);
    return tab;
}

/** The strip of edge tabs of a dock: one wrapper per tab group. */
export function TabStrip(zone)
{
    const strip = El(DomTag.Div, classes.tabStrip);
    EdgeTabGroups(GetPanels(), zone).forEach((group) =>
    {
        const wrap = El(DomTag.Div, classes.tabGroup);
        group
            .filter((id) => !IsNeverRendered(id))
            .forEach((id) => wrap.append(edgeTab(zone, id)));
        strip.append(wrap);
    });
    return strip;
}

function flyoutEntry(panels, zone, active)
{
    return ZoneTabs(panels, zone).find((item) => item === active
        || (IsTabGroup(panels, item) && MembersOf(panels, item).includes(active)));
}

function flyoutNode(panels, zone, active)
{
    const entry = flyoutEntry(panels, zone, active);
    if (!entry)
    {
        return null;
    }
    const tabs = IsTabGroup(panels, entry)
        ? { [entry]: active }
        : {};
    const node = WithFlyoutOverrides(
        {
            unfoldKeys: [NodeFoldKey(active)],
            tabs,
        },
        () => RenderNode(entry),
    );
    if (!node)
    {
        return null;
    }
    node.classList.add(classes.flyNode);
    node.style.flex = render.flexFill;
    const head = node.querySelector(selectors.nodeHeadOrLabel);
    if (head && !head.querySelector(selectors.pin))
    {
        head.append(ZonePin(zone));
    }
    return node;
}

function flyoutSizePx(panels, zone)
{
    if (zone !== Zones.bottom)
    {
        return panels.sizes[zone];
    }
    const bodyHeight = document.getElementById(ids.body).clientHeight;
    return Math.round(panels.sizes.bottom * bodyHeight);
}

/** The flyout of a dock: the shown edge tab's node, sized like the dock. */
export function ZoneFlyout(zone)
{
    const panels = GetPanels();
    const flyout = El(DomTag.Div, classes.flyout);
    const size = `${flyoutSizePx(panels, zone)}${render.pixelUnit}`;
    flyout.style.setProperty(cssVars.flyout, size);
    const active = ShownEdgeTab(panels, zone, GetFlyout().tab);
    const node = flyoutNode(panels, zone, active);
    if (node)
    {
        flyout.append(node);
    }
    return flyout;
}

function busyElsewhere()
{
    const frame = KitFrame();
    return Boolean(
        IsTabDragging()
        || frame.querySelector(MENU_SELECTOR)
        || frame.querySelector(selectors.backdrop),
    );
}

function scheduleFlyoutClose(host, zone)
{
    flyoutTimer = setTimeout(() =>
    {
        const stillOpen = GetFlyout().zone === zone;
        if (!busyElsewhere() && stillOpen && !host.contains(document.activeElement))
        {
            SetEdgeFlyout(null);
        }
    }, GetZoneFit().leaveCloseMs);
}

/** Makes the flyout close shortly after the pointer leaves the dock; bound once per dock. */
export function BindZoneFlyout(host, zone)
{
    if (host.dataset[dataKeys.flyoutBound])
    {
        return;
    }
    host.dataset[dataKeys.flyoutBound] = dataKeys.flyoutBoundValue;
    host.addEventListener(DomEvent.PointerEnter, () => clearTimeout(flyoutTimer));
    host.addEventListener(DomEvent.PointerLeave, () =>
    {
        if (GetFlyout().zone === zone)
        {
            scheduleFlyoutClose(host, zone);
        }
    });
}

/** Shows or hides the flyouts in place, with no redraw, so the slide keeps its transition. */
export function ApplyFlyoutClasses(frame)
{
    const flyout = GetFlyout();
    Zones.docks.forEach((zone) =>
    {
        frame.querySelector(`#${ids.zonePrefix}${zone}`)
            ?.classList.toggle(classes.flyoutOpen, zone === flyout.zone);
    });
    frame.querySelectorAll(selectors.edgeTab).forEach((tab) =>
    {
        const isShown = Boolean(flyout.zone) && tab.dataset[dataKeys.tab] === flyout.tab;
        tab.classList.toggle(classes.active, isShown);
    });
    RunPanelsHook(PanelsHooks.flyoutApplied, frame);
}
