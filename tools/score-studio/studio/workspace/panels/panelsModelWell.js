// The gallery well as a tree, like VS: a split holds groups or more splits, side by side (row)
// or stacked (column); each group has tabs. Pure: every function takes the panels.
import { Axes, Ids, ONE, ZERO } from './panelsShared.js';

const FIRST_GROUP_NUMBER = ONE;
const SPLIT_TYPE = 'split';
const GROUP_TYPE = 'group';
const EVEN_SHARE = 0.5;

function newGroup(id, tabs, active)
{
    return {
        type: GROUP_TYPE,
        id,
        tabs,
        active,
    };
}

/** The well tree, made when the panels have none. */
export function WellState(panels)
{
    if (!panels.well)
    {
        const galleryTab = Ids.galleryTab;
        const first = `${Ids.wellGroupPrefix}${FIRST_GROUP_NUMBER}`;
        panels.well = { root: newGroup(first, [galleryTab], galleryTab) };
    }
    return panels.well;
}

export function AllGroups(panels, node)
{
    const at = node || WellState(panels).root;
    return at.type === GROUP_TYPE
        ? [at]
        : at.children.flatMap((child) => AllGroups(panels, child));
}

export function GroupById(panels, groupId)
{
    return AllGroups(panels).find((group) => group.id === groupId) || AllGroups(panels)[0];
}

/** The group object that holds the tab, or undefined. */
export function GroupHolding(panels, id)
{
    return AllGroups(panels).find((item) => item.tabs.includes(id));
}

export function WellGroupOf(panels, id)
{
    const group = AllGroups(panels).find((item) => item.tabs.includes(id));
    return group
        ? group.id
        : null;
}

export function InWell(panels, id)
{
    return WellGroupOf(panels, id) !== null;
}

export function GalleryGroupId(panels)
{
    return WellGroupOf(panels, Ids.galleryTab) || AllGroups(panels)[0].id;
}

function nextGroupId(panels)
{
    const used = new Set(AllGroups(panels).map((group) => group.id));
    let number = FIRST_GROUP_NUMBER;
    while (used.has(`${Ids.wellGroupPrefix}${number}`))
    {
        number += 1;
    }
    return `${Ids.wellGroupPrefix}${number}`;
}

export function FindParent(panels, target, node)
{
    const at = node || WellState(panels).root;
    if (at.type !== SPLIT_TYPE)
    {
        return null;
    }
    for (const child of at.children)
    {
        if (child === target)
        {
            return at;
        }
        const found = FindParent(panels, target, child);
        if (found)
        {
            return found;
        }
    }
    return null;
}

function replaceNode(panels, oldNode, newNode)
{
    const well = WellState(panels);
    if (well.root === oldNode)
    {
        well.root = newNode;
        return;
    }
    const parent = FindParent(panels, oldNode);
    parent.children[parent.children.indexOf(oldNode)] = newNode;
}

/** Scales a split's sizes so they add up to one. */
export function NormalizeSizes(split)
{
    const total = split.sizes.reduce((sum, size) => sum + size, ZERO) || ONE;
    split.sizes = split.sizes.map((size) => size / total);
}

// A group left with no tabs goes away; a split left with one child becomes that child.
function pruneGroup(panels, group)
{
    if (group.tabs.length)
    {
        return;
    }
    if (WellState(panels).root === group)
    {
        group.tabs = [Ids.galleryTab];
        group.active = Ids.galleryTab;
        return;
    }
    const parent = FindParent(panels, group);
    const at = parent.children.indexOf(group);
    parent.children.splice(at, 1);
    parent.sizes.splice(at, 1);
    NormalizeSizes(parent);
    if (parent.children.length === ONE)
    {
        replaceNode(panels, parent, parent.children[0]);
    }
}

export function RemoveFromWell(panels, id)
{
    AllGroups(panels).forEach((group) =>
    {
        const at = group.tabs.indexOf(id);
        if (at < ZERO)
        {
            return;
        }
        group.tabs.splice(at, 1);
        if (group.active === id)
        {
            group.active = group.tabs[Math.max(ZERO, at - ONE)] || null;
        }
        pruneGroup(panels, group);
    });
}

/** Adds a tab to a group (the gallery's by default) and makes it the active one. */
export function AddToWell(panels, id, groupId, slot)
{
    const already = WellGroupOf(panels, id);
    if (already)
    {
        GroupById(panels, already).active = id;
        return;
    }
    const group = GroupById(panels, groupId || GalleryGroupId(panels));
    const at = slot === undefined
        ? group.tabs.length
        : Math.min(slot, group.tabs.length);
    group.tabs.splice(at, ZERO, id);
    group.active = id;
}

function splitDirection(side)
{
    return side === 'left' || side === 'right'
        ? Axes.row
        : Axes.column;
}

function insertBeside(parent, target, group, first)
{
    const at = parent.children.indexOf(target);
    const share = parent.sizes[at] * EVEN_SHARE;
    parent.sizes[at] = share;
    const insertAt = first
        ? at
        : at + ONE;
    parent.children.splice(insertAt, ZERO, group);
    parent.sizes.splice(insertAt, ZERO, share);
}

/** Splits a group: a new group beside it (left, right) or above or below it (top, bottom). */
export function SplitWell(panels, id, side, groupId)
{
    const target = GroupById(panels, groupId || GalleryGroupId(panels));
    const dir = splitDirection(side);
    const first = side === 'left' || side === 'top';
    const group = newGroup(nextGroupId(panels), [id], id);
    const parent = FindParent(panels, target);
    if (parent && parent.dir === dir)
    {
        insertBeside(parent, target, group, first);
        return;
    }
    replaceNode(panels, target,
        {
            type: SPLIT_TYPE,
            dir,
            children: first
                ? [group, target]
                : [target, group],
            sizes: [EVEN_SHARE, EVEN_SHARE],
        });
}
