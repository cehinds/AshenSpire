// The Layers panel's pure rules: row order, folding and search, range selection, reorder by
// stacking number, and solo with restore. No page, no files: data in, data out.
const NONE = 0;
const STEP = 1;

/** Rows top-most first: a higher stacking number is higher; unset takes the catalog position. */
export function OrderRows(rows)
{
    return rows
        .map((row, index) => ({ row, rank: Number.isFinite(row.z) ? row.z : index + STEP }))
        .sort((left, right) => right.rank - left.rank)
        .map((item) => item.row);
}

/** The rows a folded parent hides, and the rows a search does not match (parents kept). */
export function VisibleRows(rows, { folded, search })
{
    const needle = String(search ?? String()).trim().toLowerCase();
    const keep = (row) => !needle || row.label.toLowerCase().includes(needle);
    const parentKeys = new Set(rows.filter((row) => keep(row)).map((row) => row.parentKey));
    return rows.filter((row) => !hiddenByFold(row, rows, folded)
        && (keep(row) || parentKeys.has(row.key)));
}

function hiddenByFold(row, rows, folded)
{
    let parentKey = row.parentKey;
    while (parentKey)
    {
        if (folded.has(parentKey))
        {
            return true;
        }
        parentKey = rows.find((other) => other.key === parentKey)?.parentKey;
    }
    return false;
}

/** The keys from one row to another in the shown order, both ends included. */
export function RangeKeys(shownKeys, anchorKey, targetKey)
{
    const from = shownKeys.indexOf(anchorKey);
    const to = shownKeys.indexOf(targetKey);
    if (from < NONE || to < NONE)
    {
        return [targetKey];
    }
    return shownKeys.slice(Math.min(from, to), Math.max(from, to) + STEP);
}

/**
 * The stacking numbers of a row's siblings after a move: every sibling gets 1, 2, 3 from the
 * bottom, so the order is explicit. `move` is up, down, top or bottom; the result maps key to z.
 */
export function ReorderZ(siblings, key, move)
{
    const ordered = OrderRows(siblings).map((row) => row.key).reverse();
    const at = ordered.indexOf(key);
    if (at < NONE)
    {
        return {};
    }
    ordered.splice(at, STEP);
    const target = ({
        up: Math.min(at + STEP, ordered.length),
        down: Math.max(at - STEP, NONE),
        top: ordered.length,
        bottom: NONE,
    })[move];
    ordered.splice(target, NONE, key);
    return Object.fromEntries(ordered.map((name, index) => [name, index + STEP]));
}

/** The key dropped on, and whether before or after it, as a move that ReorderZ can read. */
export function DropMove(siblings, key, targetKey, after)
{
    const ordered = OrderRows(siblings).map((row) => row.key);
    const from = ordered.indexOf(key);
    const to = ordered.indexOf(targetKey);
    if (from < NONE || to < NONE || key === targetKey)
    {
        return {};
    }
    ordered.splice(from, STEP);
    const index = ordered.indexOf(targetKey) + (after ? STEP : NONE);
    ordered.splice(index, NONE, key);
    const count = ordered.length;
    return Object.fromEntries(ordered.map((name, order) => [name, count - order]));
}

/**
 * Solo one row: every other row is hidden and what each was is remembered. Solo on the same row
 * again gives every row back its remembered state. Returns { states, solo }: the state per key to
 * write, and the solo record to keep (null once restored).
 */
export function SoloStates(rows, key, solo, words)
{
    if (solo?.key === key)
    {
        return { states: { ...solo.before }, solo: null };
    }
    const before = solo?.before ?? Object.fromEntries(rows.map((row) => [row.key, row.state]));
    const states = Object.fromEntries(rows.map((row) => [
        row.key,
        row.key === key
            ? words.show
            : words.hide,
    ]));
    return { states, solo: { key, before } };
}

/** An opacity from a percent, kept between none and full. */
export function OpacityFromPercent(percent, full)
{
    const clamped = Math.min(Math.max(Number(percent), NONE), full);
    return Number.isFinite(clamped)
        ? clamped / full
        : STEP;
}

/** The percent shown for an opacity. */
export function PercentFromOpacity(opacity, full)
{
    return Math.round((Number.isFinite(opacity) ? opacity : STEP) * full);
}
