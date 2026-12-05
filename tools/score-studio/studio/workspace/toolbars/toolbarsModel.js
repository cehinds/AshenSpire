// Where each movable toolbar sits, as data: tray rows on the four edges, the toolbars docked at
// a pane's head, and floating ones. Pure: no page, no store.
// See docs/design/studio-movable-toolbars.md.
import layoutConfig from '../config/layouts.json' with { type: 'json' };
import rowB from '../config/rowB.json' with { type: 'json' };
import { ClonePlain, ONE, ZERO } from '../panels/panelsShared.js';

const { groups, edges, topEdge, placementKeys } = rowB.toolbars;
const { panes: PANES_KEY, floats: FLOATS_KEY } = placementKeys;
const ToolbarKinds = Object.freeze({ ...rowB.toolbars.targetKinds });

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function lastItem(list)
{
    return list[list.length - ONE];
}

function clamp(value, max)
{
    return Math.max(ZERO, Math.min(value, max));
}

function withoutEmpty(lists)
{
    return lists.filter(list => list.length > ZERO);
}

/** The toolbar ids, in the order Row B's groups list them. */
export function ToolbarIds()
{
    return groups.map(group => group.id);
}

/** The placement a fresh workspace starts with. */
export function DefaultToolbarPlacement()
{
    return ClonePlain(layoutConfig.defaultPanels.toolbars);
}

function claimKnown(ids, seen)
{
    const known = new Set(ToolbarIds());
    const listed = Array.isArray(ids)
        ? ids
        : [];
    // seen grows as each id is taken, so a repeat inside the same list is dropped too.
    return listed.filter(id =>
    {
        if (!known.has(id) || seen.has(id))
        {
            return false;
        }
        seen.add(id);
        return true;
    });
}

function normalizeEdges(placement, seen)
{
    const result = {};
    edges.forEach(edge =>
    {
        const rows = Array.isArray(placement[edge])
            ? placement[edge]
            : [];
        result[edge] = withoutEmpty(rows.map(row => claimKnown(row, seen)));
    });
    return result;
}

function normalizePanes(source, seen)
{
    const panes = {};
    const entries = isPlainObject(source)
        ? source
        : {};
    Object.entries(entries).forEach(([paneId, ids]) =>
    {
        const claimed = claimKnown(ids, seen);
        if (claimed.length > ZERO)
        {
            panes[paneId] = claimed;
        }
    });
    return panes;
}

function hasPosition(rect)
{
    return isPlainObject(rect) && Number.isFinite(rect.x) && Number.isFinite(rect.y);
}

function normalizeFloats(source, seen)
{
    const floats = {};
    const entries = isPlainObject(source)
        ? source
        : {};
    Object.entries(entries).forEach(([id, rect]) =>
    {
        const [claimed] = hasPosition(rect)
            ? claimKnown([id], seen)
            : [];
        if (claimed)
        {
            floats[claimed] = { x: rect.x, y: rect.y };
        }
    });
    return floats;
}

function appendToLastTopRow(placement, ids)
{
    if (ids.length === ZERO)
    {
        return;
    }
    const rows = placement[topEdge];
    if (rows.length === ZERO)
    {
        rows.push([]);
    }
    lastItem(rows).push(...ids);
}

/** A valid placement: every toolbar once, nothing unknown, no empty rows or pane lists. */
export function NormalizeToolbarPlacement(placement)
{
    if (!isPlainObject(placement))
    {
        return DefaultToolbarPlacement();
    }
    const seen = new Set();
    const result = normalizeEdges(placement, seen);
    result[PANES_KEY] = normalizePanes(placement[PANES_KEY], seen);
    result[FLOATS_KEY] = normalizeFloats(placement[FLOATS_KEY], seen);
    appendToLastTopRow(result, ToolbarIds().filter(id => !seen.has(id)));
    return result;
}

function edgeLocation(placement, id)
{
    for (const edge of edges)
    {
        const rows = placement[edge] || [];
        const row = rows.findIndex(ids => ids.includes(id));
        if (row >= ZERO)
        {
            return {
                kind: ToolbarKinds.Edge,
                edge,
                row,
                index: rows[row].indexOf(id),
            };
        }
    }
    return null;
}

function paneLocation(placement, id)
{
    const found = Object.entries(placement[PANES_KEY] || {})
        .find(([, ids]) => ids.includes(id));
    return found
        ? {
            kind: ToolbarKinds.Pane,
            paneId: found[ZERO],
            index: found[ONE].indexOf(id),
        }
        : null;
}

/** Where a toolbar is: an edge row, a pane head or a float; null when it is nowhere. */
export function ToolbarLocation(placement, id)
{
    const floatAt = (placement[FLOATS_KEY] || {})[id];
    const floating = floatAt
        ? { kind: ToolbarKinds.Float, x: floatAt.x, y: floatAt.y }
        : null;
    return edgeLocation(placement, id) || paneLocation(placement, id) || floating;
}

function removeFrom(placement, id, location)
{
    if (location.kind === ToolbarKinds.Edge)
    {
        placement[location.edge][location.row].splice(location.index, ONE);
        return;
    }
    if (location.kind === ToolbarKinds.Pane)
    {
        placement[PANES_KEY][location.paneId].splice(location.index, ONE);
        return;
    }
    delete placement[FLOATS_KEY][id];
}

function sameList(location, target)
{
    if (location.kind !== target.kind)
    {
        return false;
    }
    return location.kind === ToolbarKinds.Edge
        ? location.edge === target.edge && location.row === target.row
        : location.paneId === target.paneId;
}

// A removal earlier in the same list shifts the slot the pointer meant one place up.
function slotAfterRemoval(location, target)
{
    const shifted = sameList(location, target) && location.index < target.index;
    return shifted
        ? target.index - ONE
        : target.index;
}

function insertIntoEdge(placement, id, target, index)
{
    const rows = placement[target.edge];
    const row = rows[target.row];
    if (!row)
    {
        rows.push([id]);
        return;
    }
    row.splice(clamp(index, row.length), ZERO, id);
}

function insertIntoPane(placement, id, target, index)
{
    const ids = placement[PANES_KEY][target.paneId] || [];
    ids.splice(clamp(index, ids.length), ZERO, id);
    placement[PANES_KEY][target.paneId] = ids;
}

function insertNewRow(placement, id, target)
{
    const rows = placement[target.edge];
    rows.splice(clamp(target.row, rows.length), ZERO, [id]);
}

function insertAt(placement, id, target, index)
{
    if (target.kind === ToolbarKinds.Edge)
    {
        insertIntoEdge(placement, id, target, index);
    }
    else if (target.kind === ToolbarKinds.Pane)
    {
        insertIntoPane(placement, id, target, index);
    }
    else if (target.kind === ToolbarKinds.NewRow)
    {
        insertNewRow(placement, id, target);
    }
    else
    {
        placement[FLOATS_KEY][id] = { x: target.x, y: target.y };
    }
}

/** A new placement with the toolbar moved to the target (see ToolbarKinds in the design). */
export function MoveToolbar(placement, id, target)
{
    const next = NormalizeToolbarPlacement(ClonePlain(placement));
    const location = ToolbarLocation(next, id);
    if (!location || !isPlainObject(target))
    {
        return next;
    }
    removeFrom(next, id, location);
    // Empty rows stay until the end so the row numbers the pointer saw still point at them.
    insertAt(next, id, target, slotAfterRemoval(location, target));
    return NormalizeToolbarPlacement(next);
}

/** Whether the drop target is an edge row, a pane head, a float or a new row. */
export const ToolbarTargetKinds = ToolbarKinds;

function phonePlacement()
{
    const flat = DefaultToolbarPlacement();
    flat[topEdge] = [ToolbarIds()];
    flat[PANES_KEY] = {};
    flat[FLOATS_KEY] = {};
    return flat;
}

/**
 * The placement to draw: on a phone every toolbar sits in one top row; otherwise toolbars of
 * panes that are not placed go to the end of the last top row. The stored placement is kept.
 */
export function DrawnPlacement(placement, isPanePlaced, isPhone)
{
    if (isPhone)
    {
        return phonePlacement();
    }
    const drawn = ClonePlain(placement);
    Object.entries(drawn[PANES_KEY]).forEach(([paneId, ids]) =>
    {
        if (isPanePlaced(paneId))
        {
            return;
        }
        delete drawn[PANES_KEY][paneId];
        appendToLastTopRow(drawn, ids);
    });
    return drawn;
}

/** The target that puts a toolbar at the end of the last top row (a new row when there is none). */
export function TopEndTarget(placement)
{
    const rows = placement[topEdge];
    if (rows.length === ZERO)
    {
        return {
            kind: ToolbarKinds.NewRow,
            edge: topEdge,
            row: ZERO,
        };
    }
    const last = rows.length - ONE;
    return {
        kind: ToolbarKinds.Edge,
        edge: topEdge,
        row: last,
        index: rows[last].length,
    };
}

function fitAxis(start, length, room)
{
    return Math.max(ZERO, Math.min(start, room - length));
}

/**
 * Where a float draws: its stored spot, moved in only as far as it must to fit the layer, so
 * a window that grows again lets it go back to where it was dropped.
 */
export function FittedFloatPosition(stored, size, bounds)
{
    return {
        x: fitAxis(stored.x, size.width, bounds.width),
        y: fitAxis(stored.y, size.height, bounds.height),
    };
}
