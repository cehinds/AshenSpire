// Side by side in any dock: a split holds panes in the other direction. Pure: every function
// takes the panels and changes only them.
import { Detach, NormalizeTabGroups, ReplaceInPlace } from './panelsModel.js';
import {
    ContainerAxis,
    ContainerOf,
    DockZoneOf,
    FlexOf,
    GroupOf,
    IsSplit,
    IsWithin,
} from './panelsQueries.js';
import {
    Axes,
    Ids,
    ONE,
    SplitSides,
    ZERO,
} from './panelsShared.js';

const FALLBACK_ZONE = 'left';

function newSplitId(panels)
{
    let number = ONE;
    while (panels.tree[`${Ids.splitPrefix}${number}`])
    {
        number += ONE;
    }
    return `${Ids.splitPrefix}${number}`;
}

// A pane in a tab group splits beside the whole group, never inside it.
function wrapInSplit(panels, split)
{
    const { owner, at, id, targetId, axis, first } = split;
    const splitId = newSplitId(panels);
    panels.tree[splitId] = first
        ? [id, targetId]
        : [targetId, id];
    panels.splitDir[splitId] = axis === Axes.x
        ? Axes.row
        : Axes.column;
    panels.flex[splitId] = FlexOf(panels, targetId);
    owner.list.splice(at, ONE, splitId);
}

function placeBeside(panels, id, targetId, side)
{
    const owner = ContainerOf(panels, targetId);
    const { axis, first } = SplitSides[side];
    const at = owner.list.indexOf(targetId);
    if (ContainerAxis(panels, owner.key) !== axis)
    {
        wrapInSplit(panels, { owner, at, id, targetId, axis, first });
        return;
    }
    const insertAt = first
        ? at
        : at + ONE;
    owner.list.splice(insertAt, ZERO, id);
}

/**
 * Puts a pane beside another, on one side of it (left, right, top, bottom).
 * Returns false when it could not (onto itself, or the target is not in a dock).
 */
export function SplitBeside(panels, id, paneId, side)
{
    let targetId = GroupOf(panels, paneId) || paneId;
    if (id === targetId || IsWithin(panels, targetId, id))
    {
        return false;
    }
    const stayers = (panels.tree[targetId] || []).filter((member) => member !== id);
    Detach(panels, id);
    NormalizeTabGroups(panels);
    NormalizeSplits(panels);
    if (!ContainerOf(panels, targetId) && stayers.length === ONE)
    {
        targetId = stayers[ZERO];
    }
    if (!ContainerOf(panels, targetId))
    {
        panels.zones[DockZoneOf(panels, paneId) || FALLBACK_ZONE].push(id);
        return false;
    }
    placeBeside(panels, id, targetId, side);
    return true;
}

/** A split left with one pane becomes that pane; one left with none goes away. */
export function NormalizeSplits(panels)
{
    Object.keys(panels.tree).filter(IsSplit).forEach((split) =>
    {
        const members = panels.tree[split];
        if (members.length > ONE)
        {
            return;
        }
        if (members.length === ONE)
        {
            ReplaceInPlace(panels, split, members[ZERO]);
        }
        else
        {
            Detach(panels, split);
        }
        delete panels.tree[split];
        delete panels.splitDir[split];
    });
}
