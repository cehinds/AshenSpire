// The dock layout's moves: one entry per target kind, each with its check, its no-op test and
// its edit. Pure data, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    Clamp,
    EvenSizes,
    IsNumberedIndex,
    NONE,
    ONE,
    PAIR,
    Split,
    TabGroup,
} from './dockNodes.js';
import { NormalizeLayout } from './dockNormalize.js';
import {
    AddRoot,
    AssertSideZone,
    CreateGroup,
    FindGroup,
    FirstGroupInZone,
    NewId,
    ParentSplit,
    PlaceInZone,
    ReplaceNode,
} from './dockTree.js';

const ZONES = workspace.zones;
const NODE_KINDS = workspace.nodeKinds;
const SIDES = workspace.sides;
const TARGET_KINDS = workspace.targetKinds;
const FLOAT_RECT = workspace.floatRect;

function validateZoneTarget(layout, target)
{
    if (target.zone !== ZONES.center)
    {
        AssertSideZone(target.zone);
    }
}

function validateTabTarget(layout, target)
{
    if (!(layout.nodes[target.node] instanceof TabGroup))
    {
        throw new Error(`Dock layout: "${target.node}" is not a tab group`);
    }
}

function validateSplitTarget(layout, target)
{
    if (!SIDES[target.side] || !layout.nodes[target.node])
    {
        throw new Error(`Dock layout: bad split target "${target.node}" "${target.side}"`);
    }
}

function isZoneNoOp(layout, group, target)
{
    if (!group)
    {
        return false;
    }
    if (target.zone === ZONES.center || !IsNumberedIndex(target.index))
    {
        return FirstGroupInZone(layout, target.zone) === group;
    }
    const stack = layout.zones[target.zone] ?? [];
    const position = stack.indexOf(group.id);
    const isSole = group.children.length === ONE;
    return isSole && position >= NONE
        && (target.index === position || target.index === position + ONE);
}

// In its own group a pane only moves when an index would put it somewhere else.
function isTabNoOp(layout, group, target, paneId)
{
    if (group?.id !== target.node)
    {
        return false;
    }
    if (!IsNumberedIndex(target.index))
    {
        return true;
    }
    const last = group.children.length - ONE;
    return Clamp(target.index, NONE, last) === group.children.indexOf(paneId);
}

function isSplitNoOp(layout, group, target)
{
    return group?.id === target.node && group.children.length === ONE;
}

// A pane alone in its float only moves the window.
function updateFloat(layout, group, target)
{
    const isSoleFloat = group
        && group.children.length === ONE
        && Object.hasOwn(layout.floats, group.id);
    if (!isSoleFloat)
    {
        return false;
    }
    layout.floats[group.id] = {
        ...layout.floats[group.id],
        ...target.rect,
    };
    return true;
}

function moveToZone(layout, paneId, target)
{
    const { zone, index } = target;
    if (zone === ZONES.center || !IsNumberedIndex(index))
    {
        PlaceInZone(layout, paneId, zone);
        return;
    }
    const group = CreateGroup(layout, [paneId]);
    AddRoot(layout, zone, group.id, index);
}

function moveToTab(layout, paneId, target)
{
    layout.nodes[target.node].Insert(paneId, target.index);
}

// The target's slot is shared evenly between it and the new child.
function insertBeside(parent, nodeId, newId, after)
{
    const index = parent.children.indexOf(nodeId);
    const share = parent.sizes[index] / PAIR;
    const sizes = [...parent.sizes];
    sizes.splice(index, ONE, share, share);
    parent.Insert(newId, after
        ? index + ONE
        : index);
    parent.sizes = sizes;
}

function wrapInSplit(layout, nodeId, newId, side)
{
    const id = NewId(layout, NODE_KINDS.split);
    const children = side.after
        ? [nodeId, newId]
        : [newId, nodeId];
    const split = new Split(id, side.direction, children, EvenSizes(PAIR));
    ReplaceNode(layout, nodeId, id);
    layout.nodes[id] = split;
}

function moveToSplit(layout, paneId, target)
{
    const side = SIDES[target.side];
    const group = CreateGroup(layout, [paneId]);
    const parent = ParentSplit(layout, target.node);
    if (parent?.direction === side.direction)
    {
        insertBeside(parent, target.node, group.id, side.after);
        return;
    }
    wrapInSplit(layout, target.node, group.id, side);
}

function moveToFloat(layout, paneId, target)
{
    const group = CreateGroup(layout, [paneId]);
    layout.floats[group.id] = {
        ...FLOAT_RECT,
        ...target.rect,
    };
}

const TARGETS = Object.freeze(
    {
        [TARGET_KINDS.zone]: {
            validate: validateZoneTarget,
            isNoOp: isZoneNoOp,
            move: moveToZone,
        },
        [TARGET_KINDS.tab]: {
            validate: validateTabTarget,
            isNoOp: isTabNoOp,
            move: moveToTab,
        },
        [TARGET_KINDS.split]: {
            validate: validateSplitTarget,
            isNoOp: isSplitNoOp,
            move: moveToSplit,
        },
        [TARGET_KINDS.float]: {
            update: updateFloat,
            move: moveToFloat,
        },
    },
);

function detach(layout, paneId, group)
{
    if (!group)
    {
        delete layout.hidden[paneId];
        return;
    }
    group.Remove(paneId);
}

// Returns false when the move changed nothing. A bad target throws before anything changes.
export function MovePane(layout, paneId, target)
{
    const handler = TARGETS[target?.kind];
    if (!handler)
    {
        throw new Error(`Dock layout: unknown move target "${target?.kind}"`);
    }
    const group = FindGroup(layout, paneId);
    if (!group && !Object.hasOwn(layout.hidden, paneId))
    {
        throw new Error(`Dock layout: unknown pane "${paneId}"`);
    }
    handler.validate?.(layout, target);
    if (handler.isNoOp?.(layout, group, target, paneId))
    {
        return false;
    }
    if (handler.update?.(layout, group, target))
    {
        return true;
    }
    detach(layout, paneId, group);
    handler.move(layout, paneId, target);
    NormalizeLayout(layout);
    return true;
}
