// The panels model's core: completing the panels, taking a pane out, swapping an id in place and
// tab groups. Pure: every function takes the panels and changes only them.
import { GroupHolding, InWell, RemoveFromWell, WellState } from './panelsModelWell.js';
import {
    ContainerOf,
    GroupOf,
    HiddenZoneOf,
    IsTabGroup,
    IsWithin,
    MembersOf,
    PlacedPanel,
} from './panelsQueries.js';
import {
    CENTER_ZONE,
    CardSections,
    ClonePlain,
    DOCK_ZONES,
    Ids,
    Kinds,
    LayoutConfig,
    ONE,
    SectionId,
    ZERO,
} from './panelsShared.js';

const COMPLETE_SKIPS = new Set(['zones', 'well']);
const TREE_STACK_OF_SECTIONS = 'D';
const AFTER_MEMBER = ONE;

function completeFields(panels)
{
    Object.entries(LayoutConfig.defaultPanels)
        .filter(([key]) => !COMPLETE_SKIPS.has(key))
        .filter(([key]) => panels[key] === undefined)
        .forEach(([key, value]) =>
        {
            panels[key] = ClonePlain(value);
        });
    DOCK_ZONES.forEach((zone) =>
    {
        panels.zones[zone] = panels.zones[zone] || [];
    });
}

function restoreCardSections(panels)
{
    const stack = panels.tree[TREE_STACK_OF_SECTIONS];
    if (!stack)
    {
        return;
    }
    CardSections
        .filter((id) => !ContainerOf(panels, id))
        .filter((id) => !panels.floats[id])
        .filter((id) => !InWell(panels, id))
        .filter((id) => !HiddenZoneOf(panels, id))
        .forEach((id) => stack.push(id));
}

// A kind the layout has never seen (the game added it later) gets its section in the center,
// once; a section the user closed stays closed because its kind is known by then.
function restoreGallerySections(panels)
{
    const center = panels.zones[CENTER_ZONE];
    if (!center)
    {
        return;
    }
    const known = panels.knownKinds?.length
        ? panels.knownKinds
        : LayoutConfig.legacyGalleryKinds;
    panels.knownKinds = [...Kinds];
    Kinds
        .filter((kind) => !known.includes(kind))
        .map(SectionId)
        .filter((id) => !ContainerOf(panels, id))
        .filter((id) => !panels.floats[id])
        .filter((id) => !InWell(panels, id))
        .filter((id) => !HiddenZoneOf(panels, id))
        .forEach((id) => center.splice(insertionAt(center, id), ZERO, id));
}

// A new section goes right after the nearest section before it in the kinds' own order.
function insertionAt(center, id)
{
    const wanted = Kinds.map(SectionId);
    const before = wanted.slice(ZERO, wanted.indexOf(id)).reverse();
    const neighbour = before.find((candidate) => center.includes(candidate));
    return neighbour
        ? center.indexOf(neighbour) + ONE
        : ZERO;
}

/**
 * Makes the panels complete: every field, the well, the card sections back in their stack, and
 * the gallery sections no pane holds in the center. Safe to call again; call it after any move.
 */
export function NormalizePanels(panels)
{
    panels.zones = panels.zones || {};
    completeFields(panels);
    WellState(panels);
    restoreCardSections(panels);
    restoreGallerySections(panels);
    if (!panels.zones[CENTER_ZONE])
    {
        panels.zones[CENTER_ZONE] = Kinds
            .map(SectionId)
            .filter((id) => !PlacedPanel(panels, id));
    }
    return panels;
}

/** Takes the pane out of wherever it sits: stacks, docks, hidden lists, floats and the well. */
export function Detach(panels, id)
{
    [...Object.values(panels.tree), ...Object.values(panels.zones)].forEach((children) =>
    {
        const at = children.indexOf(id);
        if (at >= ZERO)
        {
            children.splice(at, ONE);
        }
    });
    Object.keys(panels.paneHidden).forEach((zone) =>
    {
        panels.paneHidden[zone] = panels.paneHidden[zone].filter((item) => item !== id);
    });
    delete panels.floats[id];
    RemoveFromWell(panels, id);
}

function replaceInHiddenList(panels, oldId, newId)
{
    const zone = HiddenZoneOf(panels, oldId);
    if (!zone)
    {
        return false;
    }
    const list = panels.paneHidden[zone];
    list.splice(list.indexOf(oldId), ONE, newId);
    return true;
}

function replaceInWell(panels, oldId, newId)
{
    const group = GroupHolding(panels, oldId);
    if (!group)
    {
        return false;
    }
    group.tabs.splice(group.tabs.indexOf(oldId), ONE, newId);
    if (group.active === oldId)
    {
        group.active = newId;
    }
    return true;
}

/** Puts a new id where the old one sat: its list, hidden list, well tab or float. */
export function ReplaceInPlace(panels, oldId, newId)
{
    const owner = ContainerOf(panels, oldId);
    if (owner)
    {
        owner.list.splice(owner.list.indexOf(oldId), ONE, newId);
        return;
    }
    if (replaceInHiddenList(panels, oldId, newId) || replaceInWell(panels, oldId, newId))
    {
        return;
    }
    if (panels.floats[oldId])
    {
        panels.floats[newId] = panels.floats[oldId];
        delete panels.floats[oldId];
    }
}

export function NewGroupId(panels)
{
    let number = ONE;
    while (panels.tree[`${Ids.tabGroupPrefix}${number}`])
    {
        number += ONE;
    }
    return `${Ids.tabGroupPrefix}${number}`;
}

/** A group left with one member becomes that member; one left with none goes away. */
export function NormalizeTabGroups(panels)
{
    Object.keys(panels.tabs).forEach((group) =>
    {
        const members = panels.tree[group] || [];
        if (members.length > ONE)
        {
            if (!members.includes(panels.tabs[group]))
            {
                panels.tabs[group] = members[ZERO];
            }
            return;
        }
        if (members.length === ONE)
        {
            ReplaceInPlace(panels, group, members[ZERO]);
        }
        else
        {
            Detach(panels, group);
        }
        delete panels.tree[group];
        delete panels.tabs[group];
    });
}

function addToGroup(panels, group, id, targetId)
{
    const members = panels.tree[group];
    const at = members.includes(targetId)
        ? members.indexOf(targetId) + AFTER_MEMBER
        : members.length;
    members.splice(at, ZERO, id);
    panels.tabs[group] = id;
}

function startGroup(panels, id, targetId)
{
    const created = NewGroupId(panels);
    ReplaceInPlace(panels, targetId, created);
    panels.tree[created] = [targetId, id];
    panels.tabs[created] = id;
}

/**
 * Drops a pane (or every member of a group) onto another to share one space as tabs.
 * Returns true when the pane joined.
 */
export function JoinTabs(panels, id, targetId)
{
    if (id === targetId || IsWithin(panels, targetId, id))
    {
        return false;
    }
    const targetGroup = IsTabGroup(panels, targetId)
        ? targetId
        : GroupOf(panels, targetId);
    if (targetGroup && GroupOf(panels, id) === targetGroup)
    {
        return false;
    }
    if (IsTabGroup(panels, id))
    {
        return [...MembersOf(panels, id)]
            .map((member) => JoinTabs(panels, member, targetId))
            .some(Boolean);
    }
    Detach(panels, id);
    NormalizeTabGroups(panels);
    const group = IsTabGroup(panels, targetId)
        ? targetId
        : GroupOf(panels, targetId);
    if (group)
    {
        addToGroup(panels, group, id, targetId);
    }
    else
    {
        startGroup(panels, id, targetId);
    }
    return true;
}
