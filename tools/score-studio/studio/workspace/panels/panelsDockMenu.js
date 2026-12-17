// The right-click menu of a pane title: dock it left, right or bottom, float it, make it a
// document tab, auto hide it, or reset every panel.
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ShowMenu } from '../kit/menu.js';
import {
    FloatRectFor,
    HidePaneToEdge,
    MovePane,
    ResetAllPanels,
    SetZoneAutoHide,
} from './panelsActions.js';
import { TitleOf } from './panelsContext.js';
import { GalleryGroupId } from './panelsModelWell.js';
import {
    DockZoneOf,
    GroupOf,
    HiddenEntryOf,
    IsWithin,
    ZoneOf,
} from './panelsQueries.js';
import { DropTypes, Zones } from './panelsShared.js';
import { GetPanels } from './panelsStore.js';

const MENU_KEY_PREFIX = 'workspacePanels.dockMenu.';
const SEPARATOR = '-';
const [LEFT_ZONE, RIGHT_ZONE] = Zones.sides;
const { glyphs } = render;

function text(key, params)
{
    return StudioText(`${MENU_KEY_PREFIX}${key}`, params);
}

function zoneEntry(id, zone, glyph, key)
{
    return {
        icon: glyph,
        label: text(key),
        run: () => MovePane(id, {
            type: DropTypes.zone,
            zone,
        }),
    };
}

function floatEntry(id)
{
    return {
        icon: glyphs.float,
        label: text('floating'),
        run: () => MovePane(id, {
            type: DropTypes.float,
            rect: {
                ...FloatRectFor(id),
                x: render.floatWindow.menuX,
                y: render.floatWindow.menuY,
            },
        }),
    };
}

function wellEntry(id)
{
    return {
        icon: glyphs.documentTab,
        label: text('documentTab'),
        run: () => MovePane(id, {
            type: DropTypes.well,
            group: GalleryGroupId(GetPanels()),
        }),
    };
}

function hideEntries(panels, id)
{
    if (!DockZoneOf(panels, id) || HiddenEntryOf(panels, id))
    {
        return [];
    }
    const entries = [
        {
            icon: glyphs.autoHide,
            label: text('hidePane'),
            tip: text('hidePaneTip'),
            run: () => HidePaneToEdge(id),
        },
    ];
    const group = GroupOf(panels, id);
    if (group)
    {
        entries.push({
            icon: glyphs.autoHide,
            label: text('hideGroup'),
            tip: text('hideGroupTip'),
            run: () => HidePaneToEdge(group),
        });
    }
    return entries;
}

function zoneHideEntries(panels, id)
{
    const zone = ZoneOf(panels, id);
    if (!zone)
    {
        return [];
    }
    const hidden = panels.autoHide[zone];
    return [
        {
            icon: glyphs.autoHide,
            label: hidden
                ? text('pinOpen')
                : text('autoHide'),
            tip: text('autoHideTip'),
            run: () => SetZoneAutoHide(zone, !hidden),
        },
    ];
}

function inspectorEntries(panels, id)
{
    const into = id !== render.inspectorId && !IsWithin(panels, id, render.inspectorId);
    if (!into)
    {
        return [];
    }
    return [
        {
            icon: glyphs.intoStack,
            label: text('intoInspector'),
            run: () => MovePane(id, {
                type: DropTypes.stack,
                stack: render.inspectorId,
                slot: render.stackSlotLast,
            }),
        },
    ];
}

/** The entries of a pane's dock menu. */
export function DockMenuItems(id)
{
    const panels = GetPanels();
    return [
        { head: text('head', { title: TitleOf(panels, id) }) },
        zoneEntry(id, LEFT_ZONE, glyphs.dockLeft, 'left'),
        zoneEntry(id, RIGHT_ZONE, glyphs.dockRight, 'right'),
        zoneEntry(id, Zones.bottom, glyphs.dockBottom, 'bottom'),
        floatEntry(id),
        wellEntry(id),
        ...hideEntries(panels, id),
        ...zoneHideEntries(panels, id),
        ...inspectorEntries(panels, id),
        SEPARATOR,
        {
            icon: glyphs.reset,
            label: text('resetAll'),
            run: ResetAllPanels,
        },
    ];
}

/** A stand-in anchor at the pointer, for a menu opened by a right-click. */
export function PointAnchor(event, id)
{
    const pointBox = () => (
        {
            left: event.clientX,
            right: event.clientX,
            top: event.clientY,
            bottom: event.clientY,
        }
    );
    return {
        id: `${render.ctxAnchorPrefix}${id}`,
        getAttribute: () => null,
        textContent: id,
        getBoundingClientRect: pointBox,
    };
}

/** Opens a pane's dock menu at the pointer. */
export function OpenDockMenu(event, id)
{
    ShowMenu(PointAnchor(event, id), DockMenuItems(id), false);
}
