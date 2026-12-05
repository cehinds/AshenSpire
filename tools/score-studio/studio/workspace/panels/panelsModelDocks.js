// Per-pane auto hide and whole docks: a pane's pin hides just that pane to the dock's edge and
// remembers where it sat; a dock can pack all its panes into one stack so they move as one.
// Pure: every function takes the panels and changes only them.
import { StudioText } from '../../../studioText.js';
import { Detach, JoinTabs, NormalizeTabGroups, ReplaceInPlace } from './panelsModel.js';
import { NormalizeSplits, SplitBeside } from './panelsModelSplits.js';
import {
    AncestorsOf,
    ContainerAxis,
    ContainerKeyOf,
    ContainerOf,
    DockZoneOf,
    HiddenEntryOf,
    HiddenZoneOf,
    HomeKind,
    HomeKinds,
    IsDockStack,
    IsSplit,
    IsTabGroup,
    ListForContainerKey,
    ListForKey,
    ZoneOf,
} from './panelsQueries.js';
import {
    Ids,
    ONE,
    PaneConfig,
    ZERO,
} from './panelsShared.js';

const DOCK_NAME_KEY_PREFIX = 'workspacePanels.docks.';
const FIRST_INDEX = ZERO;
const DEFAULT_DOCK_ZONE = PaneConfig.defaultHomeZone;
const SIDE_BEFORE = { x: 'left', y: 'top' };
const SIDE_AFTER = { x: 'right', y: 'bottom' };

/** Sets whether a whole dock is folded to a strip of edge tabs. */
export function SetAutoHide(panels, zone, hidden)
{
    panels.autoHide[zone] = hidden;
}

function placeOf(panels, id)
{
    const owner = ContainerOf(panels, id);
    if (!DockZoneOf(panels, id) || !owner)
    {
        return null;
    }
    const siblings = owner.list.filter((item) => item !== id);
    return {
        key: owner.key,
        index: owner.list.indexOf(id),
        partner: siblings[FIRST_INDEX] || null,
        kind: HomeKind(panels, owner.key),
        axis: ContainerAxis(panels, owner.key),
    };
}

/**
 * Hides one pane to its dock's edge and remembers its place. Returns false when the pane is
 * not in a dock.
 */
export function HidePane(panels, id)
{
    const zone = DockZoneOf(panels, id);
    const place = placeOf(panels, id);
    if (!place)
    {
        return false;
    }
    panels.paneHome[id] = place;
    Detach(panels, id);
    NormalizeTabGroups(panels);
    NormalizeSplits(panels);
    panels.paneHidden[zone].push(id);
    return true;
}

/** Remembers where a docked or auto-hidden pane sits (and its dock) just before it floats. */
export function RememberDockedPlace(panels, id)
{
    const place = placeOf(panels, id);
    if (place)
    {
        panels.paneHome[id] = { ...place, zone: DockZoneOf(panels, id) };
        return;
    }
    const hiddenZone = HiddenZoneOf(panels, id);
    if (hiddenZone && panels.paneHome[id])
    {
        panels.paneHome[id].zone = hiddenZone;
        return;
    }
    if (!panels.floats[id])
    {
        delete panels.paneHome[id];
    }
}

// Only a container in a dock counts: a floating or well one is not a place to dock back to.
function isDocked(panels, key)
{
    return key.startsWith(Ids.zoneKeyPrefix) || Boolean(DockZoneOf(panels, key));
}

// The old container counts only if it still holds the old partner; ids are reused once freed.
function homeList(panels, home)
{
    const list = ListForKey(panels, home.key);
    if (!list || !isDocked(panels, home.key))
    {
        return null;
    }
    if (home.kind === HomeKinds.Zone || !home.partner)
    {
        return list;
    }
    return list.includes(home.partner)
        ? list
        : null;
}

function besideSide(home)
{
    const before = home.index === FIRST_INDEX;
    const sides = before
        ? SIDE_BEFORE
        : SIDE_AFTER;
    return sides[home.axis];
}

function restoreHome(panels, id, zone, home)
{
    const list = homeList(panels, home);
    if (list)
    {
        list.splice(Math.min(home.index, list.length), ZERO, id);
        return;
    }
    const partnerPlaced = home.partner
        && DockZoneOf(panels, home.partner)
        && !HiddenEntryOf(panels, home.partner);
    if (partnerPlaced && home.kind === HomeKinds.Group)
    {
        JoinTabs(panels, id, home.partner);
        return;
    }
    // SplitBeside may already have docked the pane in a fallback zone; never place it twice.
    const split = partnerPlaced && SplitBeside(panels, id, home.partner, besideSide(home));
    if (split || ContainerOf(panels, id))
    {
        return;
    }
    panels.zones[zone].push(id);
}

/** Docks a hidden pane again, back where it sat when it can. Returns false when it is not hidden. */
export function ShowPane(panels, id)
{
    const zone = HiddenZoneOf(panels, id);
    if (!zone)
    {
        return false;
    }
    const home = panels.paneHome[id] || {};
    panels.paneHidden[zone] = panels.paneHidden[zone].filter((item) => item !== id);
    restoreHome(panels, id, zone, home);
    delete panels.paneHome[id];
    NormalizeTabGroups(panels);
    return true;
}

/**
 * Docks a pane's hidden entry again and pins its dock open, so the pane shows docked: a pane put
 * back into a dock that is still auto-hidden would stay a tab on the edge.
 */
export function Redock(panels, zone, id)
{
    const entry = HiddenEntryOf(panels, id);
    if (entry)
    {
        ShowPane(panels, entry);
    }
    const dockedIn = DockZoneOf(panels, id) ?? zone;
    if (panels.autoHide[dockedIn])
    {
        SetAutoHide(panels, dockedIn, false);
    }
}

/** Docks a floating pane back where it sat before it floated. False when nothing is remembered. */
export function DockFloat(panels, id)
{
    const home = panels.paneHome[id];
    if (!home || !panels.floats[id])
    {
        return false;
    }
    delete panels.floats[id];
    delete panels.paneHome[id];
    restoreHome(panels, id, home.zone || DEFAULT_DOCK_ZONE, home);
    NormalizeTabGroups(panels);
    return true;
}

function nextDockId(panels)
{
    let number = ONE;
    while (panels.tree[`${Ids.dockStackPrefix}${number}`])
    {
        number += ONE;
    }
    return `${Ids.dockStackPrefix}${number}`;
}

/** Packs a dock's panes into one stack pane so they move as one; returns the stack's id. */
export function PackDock(panels, zone)
{
    const id = nextDockId(panels);
    panels.tree[id] = [...panels.zones[zone]];
    panels.zones[zone] = [id];
    panels.dockTitles[id] = StudioText(`${DOCK_NAME_KEY_PREFIX}${zone}`);
    panels.dockHome[id] = zone;
    return id;
}

function unpackDock(panels, id, members, zone)
{
    if (zone && panels.zones[zone].length === ONE)
    {
        panels.zones[zone] = [...members];
    }
    else if (members.length === ONE)
    {
        ReplaceInPlace(panels, id, members[ZERO]);
    }
    else
    {
        Detach(panels, id);
    }
    delete panels.tree[id];
    delete panels.dockTitles[id];
    delete panels.dockHome[id];
}

/** A packed dock alone in a dock unpacks; one left with a single pane dissolves. */
export function NormalizeDockStacks(panels)
{
    Object.keys(panels.tree).filter(IsDockStack).forEach((id) =>
    {
        const members = panels.tree[id];
        const zone = ZoneOf(panels, id);
        const alone = zone && panels.zones[zone].length === ONE;
        const first = members[ZERO];
        const keepsLayout = members.length === ONE
            && (IsSplit(first) || IsTabGroup(panels, first));
        if ((members.length > ONE || keepsLayout) && !alone)
        {
            return;
        }
        unpackDock(panels, id, members, zone);
    });
}

function sharedLinks(panels, id, targetId)
{
    const linksOf = (start) => [start, ...AncestorsOf(panels, start)]
        .map((item) => ({ item, key: ContainerKeyOf(panels, item) }));
    const theirs = linksOf(targetId);
    const sharedWith = (link) => theirs.find((other) => other.key && other.key === link.key);
    return linksOf(id)
        .map((link) => [link, sharedWith(link)])
        .find(([link, other]) => other && other.item !== link.item);
}

/**
 * Moves an edge tab beside another within the nearest list the two share: group members, stack
 * panes, or the dock itself. Returns false when they share none.
 */
export function ReorderEdgeTab(panels, id, targetId, before)
{
    const pair = sharedLinks(panels, id, targetId);
    if (!pair)
    {
        return false;
    }
    const [link, other] = pair;
    const list = ListForContainerKey(panels, link.key);
    list.splice(list.indexOf(link.item), ONE);
    const at = list.indexOf(other.item);
    list.splice(before
        ? at
        : at + ONE, ZERO, link.item);
    return true;
}
