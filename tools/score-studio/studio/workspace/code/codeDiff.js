// Pure line-level diff for the Code view: identifies added/modified lines, deletion anchors and
// unified diff hunks between a baseline text and the current text.
import config from './codeDiff.json' with { type: 'json' };

const {
    lineBreak,
    carriageReturn,
    zero,
    one,
    two,
    contextLines,
    maxMatrixCells,
    changeKind,
    opKind,
    hunkKind,
    hunkHeader,
} = config;

function normalizeLineEndings(text)
{
    return String(text ?? '')
        .replaceAll(`${carriageReturn}${lineBreak}`, lineBreak)
        .replaceAll(carriageReturn, lineBreak);
}

function splitLines(text)
{
    if (!text)
    {
        return [];
    }
    return normalizeLineEndings(text).split(lineBreak);
}

function trimCommonEdges(oldLines, newLines)
{
    let start = zero;
    const minLen = Math.min(oldLines.length, newLines.length);
    while (start < minLen && oldLines[start] === newLines[start])
    {
        start += one;
    }
    let oldEnd = oldLines.length;
    let newEnd = newLines.length;
    while (
        oldEnd > start
        && newEnd > start
        && oldLines[oldEnd - one] === newLines[newEnd - one]
    )
    {
        oldEnd -= one;
        newEnd -= one;
    }
    return {
        start,
        oldEnd,
        newEnd,
    };
}

function lcsOps(oldSlice, newSlice)
{
    const rows = oldSlice.length;
    const cols = newSlice.length;
    const width = cols + one;
    const table = new Int32Array((rows + one) * width);
    for (let row = rows - one; row >= zero; row -= one)
    {
        const rowOffset = row * width;
        const nextRowOffset = (row + one) * width;
        for (let col = cols - one; col >= zero; col -= one)
        {
            table[rowOffset + col] = oldSlice[row] === newSlice[col]
                ? table[nextRowOffset + col + one] + one
                : Math.max(table[nextRowOffset + col], table[rowOffset + col + one]);
        }
    }
    return walkLcs(oldSlice, newSlice, table, width);
}

function walkLcs(oldSlice, newSlice, table, width)
{
    const ops = [];
    let row = zero;
    let col = zero;
    while (row < oldSlice.length && col < newSlice.length)
    {
        if (oldSlice[row] === newSlice[col])
        {
            ops.push({ kind: opKind.keep, text: newSlice[col] });
            row += one;
            col += one;
        }
        else if (table[(row + one) * width + col] >= table[row * width + col + one])
        {
            ops.push({ kind: opKind.del, text: oldSlice[row] });
            row += one;
        }
        else
        {
            ops.push({ kind: opKind.add, text: newSlice[col] });
            col += one;
        }
    }
    while (row < oldSlice.length)
    {
        ops.push({ kind: opKind.del, text: oldSlice[row] });
        row += one;
    }
    while (col < newSlice.length)
    {
        ops.push({ kind: opKind.add, text: newSlice[col] });
        col += one;
    }
    return ops;
}

function fallbackOps(oldSlice, newSlice)
{
    const ops = [];
    for (const line of oldSlice)
    {
        ops.push({ kind: opKind.del, text: line });
    }
    for (const line of newSlice)
    {
        ops.push({ kind: opKind.add, text: line });
    }
    return ops;
}

function buildEditScript(oldLines, newLines)
{
    const { start, oldEnd, newEnd } = trimCommonEdges(oldLines, newLines);
    const oldMid = oldLines.slice(start, oldEnd);
    const newMid = newLines.slice(start, newEnd);
    const middle = oldMid.length * newMid.length <= maxMatrixCells
        ? lcsOps(oldMid, newMid)
        : fallbackOps(oldMid, newMid);
    const ops = [];
    for (let index = zero; index < start; index += one)
    {
        ops.push({ kind: opKind.keep, text: newLines[index] });
    }
    for (const entry of middle)
    {
        ops.push(entry);
    }
    for (let index = newEnd; index < newLines.length; index += one)
    {
        ops.push({ kind: opKind.keep, text: newLines[index] });
    }
    return ops;
}

function annotateOps(ops)
{
    let oldLine = one;
    let newLine = one;
    return ops.map((entry) =>
    {
        if (entry.kind === opKind.keep)
        {
            const row = { kind: hunkKind.context, oldLine, newLine, text: entry.text };
            oldLine += one;
            newLine += one;
            return row;
        }
        if (entry.kind === opKind.del)
        {
            const row = { kind: hunkKind.del, oldLine, newLine: null, text: entry.text };
            oldLine += one;
            return row;
        }
        const row = { kind: hunkKind.add, oldLine: null, newLine, text: entry.text };
        newLine += one;
        return row;
    });
}

function recordRun(dels, adds, state)
{
    const paired = Math.min(dels.length, adds.length);
    for (let index = zero; index < paired; index += one)
    {
        state.changedLines.set(adds[index].newLine, changeKind.modified);
    }
    for (let index = paired; index < adds.length; index += one)
    {
        state.changedLines.set(adds[index].newLine, changeKind.added);
    }
    if (dels.length > adds.length)
    {
        const anchor = adds.length > zero
            ? adds[adds.length - one].newLine
            : state.lastNewLine;
        state.deletedAfter.add(anchor);
    }
    state.modified += paired;
    state.added += adds.length - paired;
    state.removed += dels.length - paired;
}

function collectChangeRun(rows, startIndex)
{
    const dels = [];
    const adds = [];
    let index = startIndex;
    while (index < rows.length && rows[index].kind !== hunkKind.context)
    {
        if (rows[index].kind === hunkKind.del)
        {
            dels.push(rows[index]);
        }
        else
        {
            adds.push(rows[index]);
        }
        index += one;
    }
    return { dels, adds, nextIndex: index };
}

function collectLineMarkers(rows)
{
    const state = {
        changedLines: new Map(),
        deletedAfter: new Set(),
        added: zero,
        removed: zero,
        modified: zero,
        lastNewLine: zero,
    };
    let index = zero;
    while (index < rows.length)
    {
        if (rows[index].kind === hunkKind.context)
        {
            state.lastNewLine = rows[index].newLine;
            index += one;
            continue;
        }
        const { dels, adds, nextIndex } = collectChangeRun(rows, index);
        index = nextIndex;
        recordRun(dels, adds, state);
        if (adds.length > zero)
        {
            state.lastNewLine = adds[adds.length - one].newLine;
        }
    }
    return state;
}

function changeRanges(rows)
{
    const ranges = [];
    let index = zero;
    while (index < rows.length)
    {
        if (rows[index].kind === hunkKind.context)
        {
            index += one;
            continue;
        }
        const start = Math.max(zero, index - contextLines);
        while (index < rows.length && rows[index].kind !== hunkKind.context)
        {
            index += one;
        }
        const end = Math.min(rows.length, index + contextLines);
        const previous = ranges[ranges.length - one];
        if (previous && start <= previous.end)
        {
            previous.end = end;
        }
        else
        {
            ranges.push({ start, end });
        }
    }
    return ranges;
}

function buildHunk(rows, range)
{
    const slice = rows.slice(range.start, range.end);
    const oldRows = slice.filter((row) => row.oldLine !== null);
    const newRows = slice.filter((row) => row.newLine !== null);
    const oldStart = oldRows.length > zero ? oldRows[zero].oldLine : zero;
    const newStart = newRows.length > zero ? newRows[zero].newLine : zero;
    const oldCount = oldRows.length;
    const newCount = newRows.length;
    const header = `${hunkHeader.prefix}${oldStart}${hunkHeader.comma}${oldCount}`
        + `${hunkHeader.plus}${newStart}${hunkHeader.comma}${newCount}${hunkHeader.suffix}`;
    return {
        header,
        oldStart,
        oldCount,
        newStart,
        newCount,
        lines: slice,
    };
}

/**
 * Computes line-level changes and unified diff hunks between `baseText` and `currentText`.
 * Returns { hasChanges, added, removed, modified, totalAdded, totalRemoved, changedLines,
 * deletedAfter, hunks }.
 */
export function ComputeLineDiff(baseText, currentText)
{
    const base = normalizeLineEndings(baseText);
    const current = normalizeLineEndings(currentText);
    if (base === current)
    {
        return {
            hasChanges: false,
            added: zero,
            removed: zero,
            modified: zero,
            totalAdded: zero,
            totalRemoved: zero,
            changedLines: new Map(),
            deletedAfter: new Set(),
            hunks: [],
        };
    }
    const rows = annotateOps(buildEditScript(splitLines(base), splitLines(current)));
    const markers = collectLineMarkers(rows);
    const hunks = changeRanges(rows).map((range) => buildHunk(rows, range));
    return {
        hasChanges: hunks.length > zero,
        added: markers.added,
        removed: markers.removed,
        modified: markers.modified,
        totalAdded: markers.added + markers.modified,
        totalRemoved: markers.removed + markers.modified,
        changedLines: markers.changedLines,
        deletedAfter: markers.deletedAfter,
        hunks,
    };
}

export const DiffChangeKind = changeKind;
export const DiffHunkKind = hunkKind;
export const DiffPrefixes = config.prefixes;
export const DiffMinChangeLine = one;
export const DiffGapThreshold = two;
