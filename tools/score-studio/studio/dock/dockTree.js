// Questions and small edits on a DockLayout's tree: parents, zones, groups, new ids and where a
// pane belongs. Pure data, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { ResolvePane } from './dockConfig.js';
import {
    Clamp,
    NONE,
    ONE,
    Split,
    TabGroup,
} from './dockNodes.js';

const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const NODE_KINDS = workspace.nodeKinds;
const NODE_ID_PREFIXES = workspace.nodeIdPrefixes;
const ALL_ZONES = Object.values(ZONES);

export function AssertSideZone(zone)
{
    if (!SIDE_ZONES.includes(zone))
    {
        throw new Error(`Dock layout: "${zone}" is not a side zone`);
    }
}

export function IsKnownPane(layout, paneId)
{
    return Object.hasOwn(layout.registry.panes, paneId);
}

export function FindGroup(layout, paneId)
{
    const groups = Object.values(layout.nodes).filter((node) => node instanceof TabGroup);
    return groups.find((group) => group.Contains(paneId)) ?? null;
}

export function ParentSplit(layout, nodeId)
{
    const splits = Object.values(layout.nodes).filter((node) => node instanceof Split);
    return splits.find((split) => split.Contains(nodeId)) ?? null;
}

// The zone a node sits in (a float is its own zone name), or null when it is nowhere.
export function ZoneOf(layout, nodeId)
{
    let current = nodeId;
    let parent = ParentSplit(layout, current);
    while (parent)
    {
        current = parent.id;
        parent = ParentSplit(layout, current);
    }
    if (Object.hasOwn(layout.floats, current))
    {
        return ZONES.float;
    }
    if (layout.zones[ZONES.center] === current)
    {
        return ZONES.center;
    }
    return SIDE_ZONES.find((zone) => layout.zones[zone].includes(current)) ?? null;
}

// The top-level node ids of a zone: the centre's one node, or a side zone's stack.
export function RootIds(layout, zone)
{
    const root = layout.zones[zone];
    if (zone === ZONES.center)
    {
        return root
            ? [root]
            : [];
    }
    return root ?? [];
}

/** The first tab group at or under a node, or null. */
export function FirstGroupUnder(layout, nodeId)
{
    const node = layout.nodes[nodeId];
    if (node instanceof TabGroup)
    {
        return node;
    }
    for (const childId of node?.children ?? [])
    {
        const group = FirstGroupUnder(layout, childId);
        if (group)
        {
            return group;
        }
    }
    return null;
}

export function FirstGroupInZone(layout, zone)
{
    for (const rootId of RootIds(layout, zone))
    {
        const group = FirstGroupUnder(layout, rootId);
        if (group)
        {
            return group;
        }
    }
    return null;
}

function isIdTaken(layout, id)
{
    const remembered = Object.values(layout.hidden).some((entry) => entry.node === id);
    return Object.hasOwn(layout.nodes, id) || remembered;
}

// The counter only grows, so an id is never reused within a session.
export function NewId(layout, kind)
{
    const prefix = NODE_ID_PREFIXES[kind];
    while (isIdTaken(layout, `${prefix}${layout.nextNumber}`))
    {
        layout.nextNumber += ONE;
    }
    const id = `${prefix}${layout.nextNumber}`;
    layout.nextNumber += ONE;
    return id;
}

export function CreateGroup(layout, paneIds)
{
    const group = new TabGroup(NewId(layout, NODE_KINDS.tabs), paneIds);
    layout.nodes[group.id] = group;
    return group;
}

export function AddRoot(layout, zone, nodeId, index)
{
    if (zone === ZONES.center)
    {
        layout.zones[zone] = nodeId;
        return;
    }
    const stack = layout.zones[zone];
    const position = Clamp(index ?? stack.length, NONE, stack.length);
    stack.splice(position, NONE, nodeId);
}

// Joins the zone's first tab group, or opens a group when the zone is empty.
export function PlaceInZone(layout, paneId, zone)
{
    const group = FirstGroupInZone(layout, zone);
    if (group)
    {
        group.Insert(paneId);
        return;
    }
    const created = CreateGroup(layout, [paneId]);
    AddRoot(layout, zone, created.id);
}

// The zone a hidden pane left, when a pane can go back to it; floats cannot.
export function RememberedZone(remembered)
{
    const isZone = remembered.zone !== ZONES.float && ALL_ZONES.includes(remembered.zone);
    return isZone
        ? remembered.zone
        : null;
}

export function HomeZone(layout, paneId)
{
    const home = ResolvePane(layout.registry, paneId).home;
    const isZone = home !== ZONES.float && ALL_ZONES.includes(home);
    return isZone
        ? home
        : workspace.fallbackHomeZone;
}

function replaceInStack(stack, oldId, newId)
{
    const index = stack.indexOf(oldId);
    if (index < NONE)
    {
        return;
    }
    if (newId === null)
    {
        stack.splice(index, ONE);
        return;
    }
    stack[index] = newId;
}

function replaceRoot(layout, oldId, newId)
{
    if (Object.hasOwn(layout.floats, oldId))
    {
        const rect = layout.floats[oldId];
        delete layout.floats[oldId];
        if (newId !== null)
        {
            layout.floats[newId] = rect;
        }
        return;
    }
    if (layout.zones[ZONES.center] === oldId)
    {
        layout.zones[ZONES.center] = newId;
        return;
    }
    for (const zone of SIDE_ZONES)
    {
        replaceInStack(layout.zones[zone], oldId, newId);
    }
}

function replaceChild(parent, oldId, newId)
{
    if (newId === null)
    {
        parent.Remove(oldId);
        return;
    }
    parent.children[parent.children.indexOf(oldId)] = newId;
}

// Puts newId where oldId was, or removes the place when newId is null.
export function ReplaceNode(layout, oldId, newId)
{
    const parent = ParentSplit(layout, oldId);
    if (parent)
    {
        replaceChild(parent, oldId, newId);
        return;
    }
    replaceRoot(layout, oldId, newId);
}

/** Every pane id under a node, in tab order. */
export function PanesUnder(layout, id)
{
    const node = layout.nodes[id];
    if (!node)
    {
        return [];
    }
    if (node instanceof TabGroup)
    {
        return [...node.children];
    }
    return node.children.flatMap((childId) => PanesUnder(layout, childId));
}

/** Every tab group id at or under a node. */
export function GroupIdsUnder(layout, id)
{
    const node = layout.nodes[id];
    if (!node)
    {
        return [];
    }
    if (node instanceof TabGroup)
    {
        return [id];
    }
    return node.children.flatMap((childId) => GroupIdsUnder(layout, childId));
}

/** Every pane id in a zone, in tab order. */
export function PanesInZone(layout, zone)
{
    return RootIds(layout, zone).flatMap((id) => PanesUnder(layout, id));
}
