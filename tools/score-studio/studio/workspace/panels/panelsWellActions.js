// What the gallery well's tabs and the tab groups' tabs do: pick, pin, close, reopen, move to
// another group and split. Each changes the store through the pure model.
import render from '../config/panelsRender.json' with { type: 'json' };
import { Detach, NormalizeTabGroups } from './panelsModel.js';
import {
    AddToWell,
    AllGroups,
    GalleryGroupId,
    GroupById,
    SplitWell,
} from './panelsModelWell.js';
import { MovePane, Say } from './panelsActions.js';
import { NodeFoldKey } from './panelsContext.js';
import { RememberClosedWellTab, TakeClosedWellTab } from './panelsTabState.js';
import { DropTypes, Ids } from './panelsShared.js';
import {
    GetGroupPinned,
    GetPanels,
    GetWellPinned,
    MutatePanels,
    SetFlyoutTab,
    SetFolded,
    SetGroupPinned,
    SetWellPinned,
} from './panelsStore.js';

const FIRST_SLOT = 0;

function toggled(list, id)
{
    return list.includes(id)
        ? list.filter((item) => item !== id)
        : [...list, id];
}

/** Makes a tab the active one of its well group. */
export function SelectWellTab(groupId, id)
{
    MutatePanels((panels) =>
    {
        GroupById(panels, groupId).active = id;
    });
}

/** Pins a well tab (keeps it first), or unpins it. */
export function ToggleWellPin(id)
{
    SetWellPinned(toggled(GetWellPinned(), id));
}

/** Pins a tab of a tab group, or unpins it. */
export function ToggleGroupPin(id)
{
    SetGroupPinned(toggled(GetGroupPinned(), id));
}

/** Closes well tabs; the well always keeps its Gallery tab. */
export function CloseWellTabs(ids)
{
    const panels = GetPanels();
    const open = AllGroups(panels).flatMap((group) => group.tabs);
    const closesEverything = open.every((id) => ids.includes(id));
    const keepsGallery = closesEverything && ids.includes(Ids.galleryTab);
    const closing = keepsGallery
        ? ids.filter((id) => id !== Ids.galleryTab)
        : ids;
    if (keepsGallery)
    {
        Say('keepsGallery');
    }
    MutatePanels((live) =>
    {
        closing.forEach((id) => Detach(live, id));
        NormalizeTabGroups(live);
    });
    closing.forEach(RememberClosedWellTab);
}

/** Brings back the tab that was closed last. */
export function ReopenWellTab()
{
    const id = TakeClosedWellTab();
    if (!id)
    {
        return;
    }
    if (id === Ids.galleryTab)
    {
        MutatePanels((panels) => AddToWell(panels, id, undefined, FIRST_SLOT));
        return;
    }
    MovePane(id, {
        type: DropTypes.well,
        group: GalleryGroupId(GetPanels()),
    });
}

/** Moves a well tab into another well group. */
export function MoveWellTabToGroup(id, targetGroupId)
{
    MutatePanels((panels) =>
    {
        Detach(panels, id);
        AddToWell(panels, id, targetGroupId);
        NormalizeTabGroups(panels);
    });
}

/** Gives a well tab a new group beside or below its own. */
export function SplitWellTab(id, side, groupId)
{
    MutatePanels((panels) =>
    {
        Detach(panels, id);
        SplitWell(panels, id, side, groupId);
        NormalizeTabGroups(panels);
    });
}

/** Floats several well tabs, each a little below and right of the one before. */
export function FloatWellTabs(ids)
{
    const { floatWindow } = render;
    ids.forEach((id, index) =>
    {
        MovePane(id, {
            type: DropTypes.float,
            rect: {
                x: floatWindow.cascadeX + index * floatWindow.cascadeStep,
                y: floatWindow.cascadeY + index * floatWindow.cascadeStep,
                w: floatWindow.w,
                h: floatWindow.h,
            },
        });
    });
}

/** Docks a pane as a tab of the gallery well. */
export function DockAsDocument(id)
{
    MovePane(id, {
        type: DropTypes.well,
        group: GalleryGroupId(GetPanels()),
    });
}

/** Shows a tab of a tab group and remembers it for the flyout. */
export function SelectGroupTab(group, id)
{
    SetFolded(NodeFoldKey(id), false);
    MutatePanels((panels) =>
    {
        panels.tabs[group] = id;
    });
    SetFlyoutTab(id);
}
