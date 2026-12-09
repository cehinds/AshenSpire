// The gallery well, like Visual Studio's document area: a tree of splits and groups, each group
// a strip of tabs over one pane. The gallery is the tab that holds the sections grid.
import render from '../config/panelsRender.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { MakeTab } from './panelsTabs.js';
import { StudioText } from '../../../studioText.js';
import { GalleryTip, TitleOf } from './panelsContext.js';
import { PanelsHooks, RunPanelsHook } from './panelsHooks.js';
import { GroupById } from './panelsModelWell.js';
import { RenderNode } from './panelsNode.js';
import { Ids, ONE } from './panelsShared.js';
import { GetPanels, GetWellPinned } from './panelsStore.js';
import { FillGalleryGrid } from './panelsWellGrid.js';
import { WellTabMenu } from './panelsTabMenus.js';
import { BuildWellNewTabButton } from './panelsWellNewTab.js';
import { InstallTabStripOverflow } from './tabStripOverflow.js';
import {
    CloseWellTabs,
    SelectWellTab,
    ToggleWellPin,
} from './panelsWellActions.js';
import { DomTag } from '../../kit/dom.js';

const { classes, dataKeys, ids, components } = render;
const DEFAULT_SHARE = ONE;

function pinnedFirst(tabs)
{
    const pinned = GetWellPinned();
    return [
        ...tabs.filter((id) => pinned.includes(id)),
        ...tabs.filter((id) => !pinned.includes(id)),
    ];
}

function wellTabSpec(panels, groupId, id)
{
    const group = GroupById(panels, groupId);
    const title = TitleOf(panels, id);
    const isGallery = id === Ids.galleryTab;
    return {
        label: title,
        title: isGallery
            ? GalleryTip()
            : StudioText('workspacePanels.tips.wellTab', { title }),
        active: group.active === id,
        pinned: GetWellPinned().includes(id),
        data: { [dataKeys.tab]: id },
        colorKey: `${render.tabColorKeys.well}${id}`,
        onSelect: () => SelectWellTab(groupId, id),
        onPin: () => ToggleWellPin(id),
        onClose: () => CloseWellTabs([id]),
        menu: () => WellTabMenu(groupId, id),
    };
}

function wellStrip(panels, group)
{
    const strip = El(DomTag.Div, classes.wellStrip);
    strip.dataset[dataKeys.group] = group.id;
    pinnedFirst(group.tabs).forEach((id) =>
    {
        const tab = MakeTab(components.wellTab, wellTabSpec(panels, group.id, id));
        RunPanelsHook(PanelsHooks.tabDrawn, tab, id, group.id);
        strip.append(tab);
    });
    const newTabButton = BuildWellNewTabButton(group.id);
    strip.append(newTabButton);
    InstallTabStripOverflow(strip, {
        tabSelector: render.selectors.wellTab,
        insertBefore: newTabButton,
    });
    return strip;
}

function wellPane(group, grid)
{
    const pane = El(DomTag.Div, classes.wellPane);
    if (group.active === Ids.galleryTab)
    {
        pane.append(grid);
        return pane;
    }
    const node = group.active && RenderNode(group.active);
    if (node)
    {
        node.style.flex = render.flexFill;
        pane.append(node);
    }
    return pane;
}

function renderWellGroup(panels, group, grid)
{
    const box = El(DomTag.Div, classes.wellGroup);
    box.dataset[dataKeys.group] = group.id;
    box.append(wellStrip(panels, group), wellPane(group, grid));
    return box;
}

function renderWellNode(panels, node, grid)
{
    if (node.type === render.wellGroupType)
    {
        return renderWellGroup(panels, node, grid);
    }
    const box = El(DomTag.Div, `${classes.wellSplit} ${classes.wellDirPrefix}${node.dir}`);
    const sizes = node.sizes ?? [];
    (node.children ?? []).forEach((child, index) =>
    {
        const part = renderWellNode(panels, child, grid);
        part.style.flex = `${sizes[index] ?? DEFAULT_SHARE}${render.flexShareSuffix}`;
        box.append(part);
    });
    return box;
}

/** Draws the well: the groups' tab strips and panes; the gallery grid goes in the gallery tab. */
export function RenderWell()
{
    const panels = GetPanels();
    const host = document.getElementById(ids.well);
    const grid = document.getElementById(ids.grid);
    if (!host || !grid)
    {
        return;
    }
    document.getElementById(ids.gridHolder).append(grid);
    host.className = classes.well;
    FillGalleryGrid(grid);
    host.replaceChildren(renderWellNode(panels, panels.well.root, grid));
    RunPanelsHook(PanelsHooks.wellDrawn, host);
}
