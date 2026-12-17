// Moving a pane to a drop target, and where a pane goes back to. Pure: every function takes the
// panels and changes only them.
import { Detach, JoinTabs, NormalizeTabGroups } from './panelsModel.js';
import {
    DockFloat,
    NormalizeDockStacks,
    PackDock,
    RememberDockedPlace,
} from './panelsModelDocks.js';
import { AddToWell, GalleryGroupId, GroupById, SplitWell } from './panelsModelWell.js';
import { SplitBeside } from './panelsModelSplits.js';
import { NormalizeLayout } from './panelsNormalize.js';
import {
    DockZoneOf,
    IsDockStack,
    IsSectionPane,
    IsWithin,
    PlacedPanel,
} from './panelsQueries.js';
import {
    DOCK_ZONES,
    DropTypes,
    HasPrefix,
    Ids,
    ONE,
    PaneConfig,
    ZERO,
} from './panelsShared.js';

const HOME_BY_PANE = new Map(PaneConfig.panes.map((pane) => [pane.id, pane.home]));

function isZoneKey(key)
{
    return HasPrefix(key, Ids.zoneKeyPrefix);
}

function moveWholeDock(panels, id, target)
{
    const zone = id.slice(Ids.wholeDockPrefix.length);
    if (target.type === DropTypes.zone && target.zone === zone)
    {
        return;
    }
    const packed = PackDock(panels, zone);
    const into = target.node || target.stack || '';
    if (into && !isZoneKey(into) && IsWithin(panels, into, packed))
    {
        NormalizeDockStacks(panels);
        return;
    }
    MoveTo(panels, packed, target);
}

function moveToWell(panels, id, target)
{
    const sameGroup = target.type === DropTypes.well && target.group
        ? GroupById(panels, target.group)
        : null;
    const inSameGroup = Boolean(sameGroup && sameGroup.tabs.includes(id));
    const previousSlot = inSameGroup
        ? sameGroup.tabs.indexOf(id)
        : ZERO;
    const adjustedSlot = inSameGroup && target.slot !== undefined && target.slot > previousSlot
        ? target.slot - ONE
        : target.slot;
    Detach(panels, id);
    NormalizeTabGroups(panels);
    if (target.type === DropTypes.well)
    {
        AddToWell(panels, id, target.group, adjustedSlot);
        return;
    }
    SplitWell(panels, id, target.side, target.group);
}

function stackList(panels, stack)
{
    return isZoneKey(stack)
        ? panels.zones[stack.slice(Ids.zoneKeyPrefix.length)]
        : panels.tree[stack];
}

function placeInTarget(panels, id, target)
{
    if (target.type === DropTypes.zone)
    {
        panels.zones[target.zone].push(id);
    }
    if (target.type === DropTypes.stack)
    {
        const list = stackList(panels, target.stack);
        if (!list)
        {
            panels.zones[PaneConfig.defaultHomeZone].push(id);
            return;
        }
        list.splice(Math.min(target.slot, list.length), ZERO, id);
    }
    if (target.type === DropTypes.float)
    {
        panels.floats[id] = target.rect;
    }
}

function moveToList(panels, id, target)
{
    const droppedIntoItself = target.type === DropTypes.stack
        && !isZoneKey(target.stack)
        && IsWithin(panels, target.stack, id);
    if (droppedIntoItself)
    {
        return false;
    }
    if (target.type === DropTypes.float)
    {
        RememberDockedPlace(panels, id);
    }
    Detach(panels, id);
    placeInTarget(panels, id, target);
    NormalizeTabGroups(panels);
    return true;
}

/**
 * Moves a pane to a drop target: { type: 'zone', zone }, { type: 'stack', stack, slot },
 * { type: 'float', rect }, { type: 'split', node, side }, { type: 'tab', node },
 * { type: 'well', group, slot } or { type: 'wellSplit', group, side }. A pane id 'dock:left'
 * moves the whole dock. Returns the panels, tidied, ready to paint.
 */
export function MoveTo(panels, id, target)
{
    if (HasPrefix(id, Ids.wholeDockPrefix))
    {
        moveWholeDock(panels, id, target);
    }
    else if (target.type === DropTypes.split)
    {
        SplitBeside(panels, id, target.node, target.side);
    }
    else if (target.type === DropTypes.well || target.type === DropTypes.wellSplit)
    {
        moveToWell(panels, id, target);
    }
    else if (target.type === DropTypes.tab)
    {
        JoinTabs(panels, id, target.node);
    }
    else
    {
        moveToList(panels, id, target);
    }
    return NormalizeLayout(panels);
}

function homeOfStack(panels, home)
{
    const hasStack = Object.hasOwn(panels.tree, home.stack);
    const placed = hasStack && (!home.fallbackZone || PlacedPanel(panels, home.stack));
    return placed
        ? { type: DropTypes.stack, stack: home.stack, slot: PaneConfig.defaultStackSlot }
        : { type: DropTypes.zone, zone: home.fallbackZone ?? PaneConfig.defaultHomeZone };
}

function homeOfConfig(panels, id)
{
    const home = HOME_BY_PANE.get(id) || {};
    if (home.stack)
    {
        return homeOfStack(panels, home);
    }
    if (home.well)
    {
        return { type: DropTypes.well, group: GalleryGroupId(panels) };
    }
    return {
        type: DropTypes.zone,
        zone: home.zone || PaneConfig.defaultHomeZone,
    };
}

/** Docks a floating pane where it last sat in the docks, else at its home. */
export function DockBack(panels, id)
{
    if (DockFloat(panels, id))
    {
        return NormalizeLayout(panels);
    }
    return MoveTo(panels, id, HomeTarget(panels, id));
}

/** Where a floating pane docks back to. */
export function HomeTarget(panels, id)
{
    if (IsDockStack(id))
    {
        return { type: DropTypes.zone, zone: panels.dockHome[id] || DOCK_ZONES[ZERO] };
    }
    if (IsSectionPane(panels, id))
    {
        const host = panels.sectionPanes[id].host;
        return {
            type: DropTypes.zone,
            zone: DockZoneOf(panels, host) || PaneConfig.defaultHomeZone,
        };
    }
    return homeOfConfig(panels, id);
}
