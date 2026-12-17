// The Causes pane's tree, as plain data: the nodes the game described, which are open, and how
// many children of each have come. It draws nothing and asks for nothing; the caller sends the
// requests this says are needed and feeds the replies back.
import config from './playDebug.json' with { type: 'json' };

const { causes } = config;
const NO_ITEMS = 0;
const FIRST = 0;
const NO_FOCUS = null;
const PATH_ONLY = 1;

export const Phase = Object.freeze({
    idle: 'idle',
    loading: 'loading',
    ready: 'ready',
    empty: 'empty',
});

/** A tree with nothing in it. */
export function NewCauseModel()
{
    return {
        generation: NO_ITEMS,
        focusId: NO_FOCUS,
        phase: Phase.idle,
        truncated: false,
        nodes: new Map(),
        children: new Map(),
        pathChild: new Map(),
        open: new Set(),
        selectedId: NO_FOCUS,
    };
}

/** Starts a tree for the event `focusId`; returns the generation its requests must carry. */
export function StartCauses(model, focusId)
{
    model.generation += 1;
    model.focusId = focusId;
    model.phase = Phase.loading;
    model.truncated = false;
    model.nodes.clear();
    model.children.clear();
    model.pathChild.clear();
    model.open.clear();
    model.selectedId = focusId;
    return model.generation;
}

/** Forgets the tree (a new game has new cause ids) and goes back to the empty state. */
export function ResetCauses(model)
{
    StartCauses(model, NO_FOCUS);
    model.phase = Phase.idle;
}

/** Takes the path reply: the nodes root first. Returns the nodes whose children to ask for. */
export function ApplyCausePath(model, payload)
{
    if (payload.requestId !== model.generation)
    {
        return [];
    }
    if (payload.nodes.length === NO_ITEMS)
    {
        model.phase = Phase.empty;
        return [];
    }
    payload.nodes.forEach((node) => model.nodes.set(node.id, node));
    const above = payload.nodes.slice(FIRST, -1);
    above.forEach((node, index) =>
    {
        const child = payload.nodes[index + 1];
        model.open.add(node.id);
        model.pathChild.set(node.id, child.id);
        model.children.set(node.id, {
            ids: [child.id],
            total: PATH_ONLY,
        });
    });
    model.phase = Phase.ready;
    model.truncated = Boolean(payload.truncated);
    return above;
}

/** Takes one page of a node's children; false when the reply is for an older tree. */
export function ApplyCauseChildren(model, payload)
{
    if (payload.requestId !== model.generation || !model.nodes.has(payload.id))
    {
        return false;
    }
    payload.nodes.forEach((node) => model.nodes.set(node.id, node));
    const known = payload.offset === FIRST
        ? []
        : model.children.get(payload.id)?.ids ?? [];
    const ids = [...known, ...payload.nodes.map((node) => node.id)];
    const onPath = model.pathChild.get(payload.id);
    model.children.set(payload.id, {
        ids: onPath === undefined || ids.includes(onPath)
            ? ids
            : [...ids, onPath],
        total: payload.total,
    });
    return true;
}

/** The first id of a node's children that has not come yet, or null when all have. */
export function MoreCauses(model, id)
{
    const loaded = model.children.get(id);
    if (!loaded)
    {
        return null;
    }
    return loaded.total > loaded.ids.length
        ? {
            offset: loaded.ids.length,
            remaining: loaded.total - loaded.ids.length,
        }
        : null;
}

/** Opens or folds a node; true when its children have to be asked for. */
export function ToggleCause(model, id)
{
    if (model.open.has(id))
    {
        model.open.delete(id);
        return false;
    }
    model.open.add(id);
    return !model.children.has(id) && (model.nodes.get(id)?.childCount ?? NO_ITEMS) > NO_ITEMS;
}

function rowsBelow(model, id, depth, rows)
{
    const node = model.nodes.get(id);
    const loaded = model.children.get(id);
    const isOpen = model.open.has(id);
    rows.push({
        node,
        depth,
        open: isOpen,
        expandable: node.childCount > NO_ITEMS,
        selected: id === model.selectedId,
        focus: id === model.focusId,
    });
    if (!isOpen || !loaded)
    {
        return;
    }
    loaded.ids.forEach((childId) => rowsBelow(model, childId, depth + 1, rows));
    const more = MoreCauses(model, id);
    if (more)
    {
        rows.push({
            more: {
                parentId: id,
                ...more,
            },
            depth: depth + 1,
        });
    }
}

/**
 * The tree as flat rows in reading order: { node, depth, open, expandable, selected, focus } or a
 * { more } row.
 */
export function CauseRows(model)
{
    const [rootId] = [...model.nodes.keys()];
    if (rootId === undefined)
    {
        return [];
    }
    const rows = [];
    rowsBelow(model, rootId, FIRST, rows);
    return rows;
}

/** How many children one request asks for. */
export function CausePageSize()
{
    return causes.pageSize;
}
