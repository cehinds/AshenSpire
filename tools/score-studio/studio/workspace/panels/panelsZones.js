// The three docks (left, right, bottom): what each holds, whether it is open, folded to an edge
// strip, or both (some panes hidden on their own), and how big it is.
import render from '../config/panelsRender.json' with { type: 'json' };
import { BindZoneFlyout, TabStrip, ZoneFlyout } from './panelsEdge.js';
import { AppendNodes } from './panelsNode.js';
import { DockBar } from './panelsPins.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { DockPaneCount, WholeDockHidden } from './panelsQueries.js';
import { ZoneSizeCss } from './panelsSizing.js';
import { DOCK_ZONES, PaneConfig } from './panelsShared.js';
import {
    GetFlyout,
    GetPanels,
    GetZoneFit,
    IsFolded,
} from './panelsStore.js';

const { classes, ids, cssVars } = render;

function zoneHost(zone)
{
    return document.getElementById(`${ids.zonePrefix}${zone}`);
}

function zoneState(panels, zone)
{
    const docked = panels.zones[zone].length;
    const alone = panels.paneHidden[zone].length;
    const hidden = Boolean((docked || alone) && WholeDockHidden(panels, zone));
    return {
        empty: !docked && !alone,
        hidden,
        mixed: !hidden && alone > 0,
    };
}

function paintZoneClasses(host, zone, state)
{
    const open = (state.hidden || state.mixed) && GetFlyout().zone === zone;
    host.classList.toggle(classes.autoHidden, state.hidden);
    host.classList.toggle(classes.hasStrip, state.mixed);
    host.classList.toggle(classes.flyoutOpen, open);
}

function drawOpenZone(host, panels, zone, state)
{
    host.replaceChildren();
    const wantsBar = DockPaneCount(panels, zone) >= PaneConfig.dockBarMinPanes;
    if (PaneConfig.showDockBar && wantsBar)
    {
        host.append(DockBar(zone));
    }
    AppendNodes(host, panels.zones[zone]);
    if (state.mixed)
    {
        host.append(TabStrip(zone), ZoneFlyout(zone));
    }
}

/** Draws one dock into its element. */
export function RenderZone(zone)
{
    const panels = GetPanels();
    const host = zoneHost(zone);
    const state = zoneState(panels, zone);
    paintZoneClasses(host, zone, state);
    if (state.empty)
    {
        host.replaceChildren();
    }
    else if (state.hidden)
    {
        host.replaceChildren(TabStrip(zone), ZoneFlyout(zone));
        BindZoneFlyout(host, zone);
    }
    else
    {
        drawOpenZone(host, panels, zone, state);
        BindZoneFlyout(host, zone);
    }
    RunPanelsHook(PanelsHooks.zoneDrawn, host, zone);
}

/** Draws all three docks and sets their sizes on the body. */
export function RenderZones()
{
    const body = document.getElementById(ids.body);
    const panels = GetPanels();
    const zoneFit = GetZoneFit();
    body.style.setProperty(cssVars.strip, `${zoneFit.tabStripPx}${render.pixelUnit}`);
    DOCK_ZONES.forEach(RenderZone);
    DOCK_ZONES.forEach((zone) =>
    {
        body.style.setProperty(cssVars.zones[zone], ZoneSizeCss(panels, zone, zoneFit, IsFolded));
    });
}
