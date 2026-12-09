// The pins that auto hide: one on each pane and tab group (hides just that), one on a dock's bar
// (hides every pane in the dock), and the dock bar itself.
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { MakeComponent } from '../kit/components.js';
import {
    HidePaneToEdge,
    RedockFromEdge,
    SetZoneAutoHide,
} from './panelsActions.js';
import { DockName } from './panelsContext.js';
import { DockZoneOf, HiddenEntryOf, IsTabGroup } from './panelsQueries.js';
import { GetPanels } from './panelsStore.js';

const TIP_PREFIX = 'workspacePanels.tips.';
const { classes, components, glyphs } = render;

function tip(key, params)
{
    return StudioText(`${TIP_PREFIX}${key}`, params);
}

function bindPinClick(pin, action)
{
    pin.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        action();
    });
}

function paneActionFor(panels, id)
{
    const zone = DockZoneOf(panels, id);
    const entry = HiddenEntryOf(panels, id);
    const zoneHidden = Boolean(zone && panels.autoHide[zone] && !entry);
    const action = () =>
    {
        if (entry)
        {
            RedockFromEdge(zone, id);
            return;
        }
        if (zoneHidden)
        {
            SetZoneAutoHide(zone, false);
            return;
        }
        HidePaneToEdge(id);
    };
    return {
        action,
        docked: !entry && !zoneHidden,
    };
}

/** One pin per pane (and per tab group): pressed while docked, unpressed while hidden. */
export function PanePin(id)
{
    const panels = GetPanels();
    const { action, docked } = paneActionFor(panels, id);
    const pin = MakeComponent(components.pin, docked);
    const dockedTip = IsTabGroup(panels, id)
        ? tip('groupAutoHide')
        : tip('paneAutoHide');
    pin.title = docked
        ? dockedTip
        : tip('paneDock');
    pin.setAttribute(DomAttr.ariaPressed, String(docked));
    bindPinClick(pin, action);
    return pin;
}

/** The pin of a dock: auto hide the whole dock, or pin it open. */
export function ZonePin(zone)
{
    const hidden = GetPanels().autoHide[zone];
    const pin = MakeComponent(components.pin, !hidden);
    pin.title = hidden
        ? tip('zonePinOpen')
        : tip('zonePinFold');
    pin.setAttribute(DomAttr.ariaPressed, String(!hidden));
    bindPinClick(pin, () => SetZoneAutoHide(zone, !hidden));
    return pin;
}

/** The bar of a dock that holds several panes: its name and the pin that folds them all. */
export function DockBar(zone)
{
    const bar = El(DomTag.Div, classes.dockBar);
    const dockName = DockName(zone);
    const pin = ZonePin(zone);
    pin.title = tip('dockBarPin', { dock: dockName.toLowerCase() });
    bar.title = tip('dockBarDrag', { dock: dockName.toLowerCase() });
    bar.append(
        El(DomTag.Span, classes.grip, glyphs.grip),
        El(DomTag.Span, classes.dockTitle, dockName),
        El(DomTag.Span, classes.grow),
        pin,
    );
    return bar;
}
