// What a click in the dock does: each action changes the store through the pure model, then says
// so in a toast. The renderer never changes the panels itself; it only reads them.
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { WorkspaceToast } from '../kit/toast.js';
import { Detach, NormalizeTabGroups } from './panelsModel.js';
import { HidePane, Redock, SetAutoHide, ShowPane } from './panelsModelDocks.js';
import { FreshStartSafely } from './panelsLayoutStart.js';
import { MoveTo } from './panelsModelMove.js';
import { AncestorsOf, DockZoneOf, GroupOf, ShownPaneOf, ZoneAllFolded } from './panelsQueries.js';
import { NodeFoldKey, TitleOf } from './panelsContext.js';
import {
    GetDefaultLayoutKey,
    GetFoldedKeys,
    GetLastFloat,
    GetPanels,
    GetSavedLayouts,
    IsFolded,
    MutatePanels,
    SetFlyout,
    SetFolded,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
} from './panelsStore.js';
import { DropTypes, Zones } from './panelsShared.js';

const MESSAGE_PREFIX = 'workspacePanels.messages.';
const SIDE_ZONES = Zones.sides;
const AUTO_HIDE_ON = 'autoHideOn';
const AUTO_HIDE_OFF = 'autoHideOff';

/** Shows a toast from the panels messages; params fill its {tokens}. */
export function Say(messageKey, params)
{
    WorkspaceToast(StudioText(`${MESSAGE_PREFIX}${messageKey}`, params), null);
}

/** The rect a pane floats at: where it last floated, else the default window. */
export function FloatRectFor(id)
{
    const { floatWindow } = render;
    return GetLastFloat(id) ?? {
        x: floatWindow.x,
        y: floatWindow.y,
        w: floatWindow.w,
        h: floatWindow.h,
    };
}

/** Moves a pane to a drop target ({ type: 'zone', zone } and the like). */
export function MovePane(id, target)
{
    MutatePanels((panels) => MoveTo(panels, id, target));
}

/** Floats a pane at its last floating rect. */
export function FloatPane(id)
{
    MovePane(id, {
        type: DropTypes.float,
        rect: FloatRectFor(id),
    });
}

/** Takes a pane out of the layout, as closing its tab does. */
export function ClosePane(id)
{
    MutatePanels((panels) =>
    {
        Detach(panels, id);
        NormalizeTabGroups(panels);
    });
}

/** Hides one pane (or tab group) to its dock's edge. */
export function HidePaneToEdge(id)
{
    const hidden = MutatePanels((panels) => HidePane(panels, id));
    if (!hidden)
    {
        return;
    }
    SetFlyout(null);
    Say('hidden', { title: TitleOf(GetPanels(), id) });
}

/** Docks a hidden pane again, back where it sat. */
export function ShowHiddenPane(id)
{
    MutatePanels((panels) => ShowPane(panels, id));
    SetFlyout(null);
}

/** The pin on an edge tab or a flyout: docks the hidden entry and pins its dock open. */
export function RedockFromEdge(zone, id)
{
    MutatePanels((panels) => Redock(panels, zone, id));
    SetFlyout(null);
}

/** Folds a whole dock to its edge strip, or pins it open. */
export function SetZoneAutoHide(zone, hidden)
{
    MutatePanels((panels) => SetAutoHide(panels, zone, hidden));
    SetFlyout(null);
    Say(hidden
        ? AUTO_HIDE_ON
        : AUTO_HIDE_OFF);
}

function unfoldShownPanes(panels, zone)
{
    panels.zones[zone]
        .map((id) => ShownPaneOf(panels, id))
        .forEach((id) => SetFolded(NodeFoldKey(id), false));
}

/** Folds or unfolds a pane; a side dock with every pane folded folds to its edge instead. */
export function ToggleNodeFold(id)
{
    const key = NodeFoldKey(id);
    SetFolded(key, !IsFolded(key));
    const panels = GetPanels();
    const zone = DockZoneOf(panels, id);
    if (SIDE_ZONES.includes(zone) && ZoneAllFolded(panels, zone, IsFolded))
    {
        unfoldShownPanes(panels, zone);
        SetZoneAutoHide(zone, true);
    }
}

/** Opens an edge tab's flyout: unfolds it, makes it its group's shown tab and shows the flyout. */
export function OpenEdgeTab(zone, id)
{
    const panels = GetPanels();
    [id, ...AncestorsOf(panels, id)].forEach((key) => SetFolded(NodeFoldKey(key), false));
    const group = GroupOf(panels, id);
    if (group)
    {
        MutatePanels((live) =>
        {
            live.tabs[group] = id;
        });
    }
    SetFlyout(zone, id);
}

/** Resets every panel to the default layout: the chosen one, else the built-in default. */
export function ResetAllPanels()
{
    const fresh = FreshStartSafely(
        null,
        GetSavedLayouts(),
        GetDefaultLayoutKey(),
        GetFoldedKeys(),
    );
    SetPanels(fresh.panels);
    SetFoldedKeys(fresh.foldedKeys);
    SetLayoutName(fresh.name);
}
