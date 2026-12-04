// Keeps a DockLayout tidy after every change: no empty containers, no one-child or nested
// same-direction splits, no orphans, valid active tabs and split sizes that sum to 1.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    NONE,
    ONE,
    Split,
} from './dockNodes.js';
import {
    ParentSplit,
    ReplaceNode,
    RootIds,
} from './dockTree.js';

const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;

function removeNode(layout, id, replacementId)
{
    ReplaceNode(layout, id, replacementId);
    delete layout.nodes[id];
    return true;
}

// A split inside a split of the same direction gives its children to the parent.
function flattenIntoParent(layout, split)
{
    const parent = ParentSplit(layout, split.id);
    if (parent?.direction !== split.direction)
    {
        return false;
    }
    parent.NormalizeSizes();
    split.NormalizeSizes();
    const index = parent.children.indexOf(split.id);
    const slot = parent.sizes[index];
    parent.children.splice(index, ONE, ...split.children);
    parent.sizes.splice(index, ONE, ...split.sizes.map((size) => size * slot));
    delete layout.nodes[split.id];
    return true;
}

// One structural fix per call so a mutation never runs under an open iteration.
function collapseOnce(layout)
{
    for (const [id, node] of Object.entries(layout.nodes))
    {
        const isEmpty = node.children.length === NONE;
        const isLoneSplit = node instanceof Split && node.children.length === ONE;
        if (isEmpty)
        {
            return removeNode(layout, id, null);
        }
        if (isLoneSplit)
        {
            return removeNode(layout, id, node.children[NONE]);
        }
        if (node instanceof Split && flattenIntoParent(layout, node))
        {
            return true;
        }
    }
    return false;
}

function dropDanglingReferences(layout)
{
    const exists = (id) => Object.hasOwn(layout.nodes, id);
    for (const node of Object.values(layout.nodes))
    {
        if (node instanceof Split)
        {
            node.children.filter((id) => !exists(id)).forEach((id) => node.Remove(id));
        }
    }
    for (const zone of SIDE_ZONES)
    {
        layout.zones[zone] = layout.zones[zone].filter(exists);
    }
    if (!exists(layout.zones[ZONES.center]))
    {
        layout.zones[ZONES.center] = null;
    }
    for (const id of Object.keys(layout.floats).filter((key) => !exists(key)))
    {
        delete layout.floats[id];
    }
}

function reachableIds(layout)
{
    const reachable = new Set();
    const visit = (id) =>
    {
        if (reachable.has(id) || !layout.nodes[id])
        {
            return;
        }
        reachable.add(id);
        if (layout.nodes[id] instanceof Split)
        {
            layout.nodes[id].children.forEach(visit);
        }
    };
    const roots = [
        ...RootIds(layout, ZONES.center),
        ...SIDE_ZONES.flatMap((zone) => layout.zones[zone]),
        ...Object.keys(layout.floats),
    ];
    roots.forEach(visit);
    return reachable;
}

function dropOrphans(layout)
{
    const reachable = reachableIds(layout);
    for (const id of Object.keys(layout.nodes))
    {
        if (!reachable.has(id))
        {
            delete layout.nodes[id];
        }
    }
}

export function NormalizeLayout(layout)
{
    dropDanglingReferences(layout);
    while (collapseOnce(layout))
    {
        dropDanglingReferences(layout);
    }
    dropOrphans(layout);
    for (const node of Object.values(layout.nodes))
    {
        node.FixActive?.();
        node.NormalizeSizes?.();
    }
}
