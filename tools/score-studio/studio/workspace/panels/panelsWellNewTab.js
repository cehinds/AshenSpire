// Edge-style '+' new-tab button beside the tabs in each well strip, opening a menu of workspace
// tabs and panes to add directly into that tab group.
import config from './panelsWellNewTab.json' with { type: 'json' };
import render from '../config/panelsRender.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { BindMenu } from '../kit/menu.js';
import { MovePane } from './panelsActions.js';
import { IsNeverRendered, TitleOf } from './panelsContext.js';
import { GroupById } from './panelsModelWell.js';
import {
    CardSections,
    DropTypes,
    Ids,
    PaneConfig,
    SECTION_PREFIX,
} from './panelsShared.js';
import { GetPanels } from './panelsStore.js';
import { HasClosedWellTabs } from './panelsTabState.js';
import {
    MoveWellTabToGroup,
    ReopenWellTab,
    SelectWellTab,
} from './panelsWellActions.js';

const { svg, text } = config;
const EXCLUDED = new Set([
    ...config.excludedIds,
    ...CardSections,
    ...(PaneConfig.gitViewPanes || []),
]);

function isOfferablePane(pane)
{
    if (!pane?.id || pane.hidden || IsNeverRendered(pane.id))
    {
        return false;
    }
    if (pane.id.startsWith(SECTION_PREFIX) || EXCLUDED.has(pane.id))
    {
        return false;
    }
    return true;
}

function openInGroup(groupId, id, inGroup)
{
    if (inGroup)
    {
        SelectWellTab(groupId, id);
        return;
    }
    if (id === Ids.galleryTab)
    {
        MoveWellTabToGroup(id, groupId);
        return;
    }
    MovePane(id, {
        type: DropTypes.well,
        group: groupId,
    });
}

function entryFor(panels, groupId, id, groupTabs)
{
    const inGroup = groupTabs.includes(id);
    return {
        id,
        label: TitleOf(panels, id),
        inGroup,
        hint: inGroup ? render.glyphs.check : '',
        run: () => openInGroup(groupId, id, inGroup),
    };
}

/** Pure list of panes offered by the '+' button for `groupId`. */
export function WellNewTabChoices(panels, groupId)
{
    const group = GroupById(panels, groupId);
    const groupTabs = group?.tabs || [];
    const offerable = PaneConfig.panes.filter(isOfferablePane);
    const wellIds = offerable
        .filter((pane) => pane.home?.well)
        .map((pane) => pane.id);
    if (!groupTabs.includes(Ids.galleryTab))
    {
        wellIds.unshift(Ids.galleryTab);
    }
    const moreIds = offerable
        .filter((pane) => !pane.home?.well)
        .map((pane) => pane.id);
    return {
        wellPanes: wellIds.map((id) => entryFor(panels, groupId, id, groupTabs)),
        morePanes: moreIds.map((id) => entryFor(panels, groupId, id, groupTabs)),
        canReopen: HasClosedWellTabs(),
    };
}

/** Menu entries for the Edge-style '+' new tab button in `groupId`. */
export function WellNewTabMenu(groupId)
{
    const panels = GetPanels();
    const { wellPanes, morePanes, canReopen } = WellNewTabChoices(panels, groupId);
    const items = [];
    if (wellPanes.length)
    {
        items.push({ head: StudioText(text.workspaceHead) }, ...wellPanes);
    }
    if (morePanes.length)
    {
        if (items.length)
        {
            items.push(config.separator);
        }
        items.push({ head: StudioText(text.moreHead) }, ...morePanes);
    }
    if (canReopen)
    {
        items.push(config.separator, {
            label: StudioText(text.reopen),
            hint: StudioText(text.reopenShortcut),
            run: ReopenWellTab,
        });
    }
    return items;
}

function buildPlusSvg()
{
    const icon = document.createElementNS(svg.ns, svg.tag);
    icon.setAttribute(svg.viewBoxAttr, svg.viewBox);
    icon.setAttribute(config.ariaHiddenAttr, config.trueValue);
    icon.classList.add(svg.className);
    const path = document.createElementNS(svg.ns, svg.pathTag);
    path.setAttribute(svg.dAttr, svg.plusPath);
    path.setAttribute(svg.fillAttr, svg.fill);
    path.setAttribute(svg.strokeAttr, svg.stroke);
    path.setAttribute(svg.strokeWidthAttr, svg.strokeWidth);
    path.setAttribute(svg.strokeLinecapAttr, svg.strokeLinecap);
    icon.append(path);
    return icon;
}

/** Creates the Edge-style '+' button sitting right after the tabs in a well tab strip. */
export function BuildWellNewTabButton(groupId)
{
    const button = document.createElement(config.buttonTag);
    button.setAttribute(config.typeAttr, config.buttonType);
    button.className = config.buttonClass;
    button.setAttribute(config.ariaLabelAttr, StudioText(text.label));
    button.title = StudioText(text.tip);
    button.append(buildPlusSvg());
    BindMenu(button, () => WellNewTabMenu(groupId));
    return button;
}
