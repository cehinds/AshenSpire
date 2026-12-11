// Pure model of the History pane: the undo and redo stacks as one list of states, each named by
// what changed from the one before. A click on an entry means that many undos or redos.
import table from './historyTimeline.json' with { type: 'json' };

const KINDS = table.kinds;
const FIRST = 0;
const NONE = 0;
const NEXT = 1;

function parseSnapshot(text)
{
    try
    {
        return JSON.parse(text) ?? {};
    }
    catch
    {
        return null;
    }
}

const memo = new Map();
let memoSize = NONE;

function remember(beforeText, afterText, areas)
{
    if (memoSize >= table.memoLimit)
    {
        memo.clear();
        memoSize = NONE;
    }
    if (!memo.has(beforeText))
    {
        memo.set(beforeText, new Map());
    }
    memo.get(beforeText).set(afterText, areas);
    memoSize += NEXT;
}

/** The top-level keys of two snapshots (JSON text) that differ; each pair is worked out once. */
export function ChangedAreas(beforeText, afterText)
{
    const known = memo.get(beforeText)?.get(afterText);
    if (known)
    {
        return known;
    }
    const areas = changedAreas(beforeText, afterText);
    remember(beforeText, afterText, areas);
    return areas;
}

function changedAreas(beforeText, afterText)
{
    const before = parseSnapshot(beforeText);
    const after = parseSnapshot(afterText);
    if (!before || !after)
    {
        return [];
    }
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys]
        .filter((key) => !table.ignoredAreas.includes(key))
        .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

/** The label the change that left this state recorded, or null (a state the user never named). */
export function StepLabelOf(snapshotText)
{
    return parseSnapshot(snapshotText)?.nextLabel ?? null;
}

/** The entries: oldest first, each { index, kind, areas }. areas is empty for the first. */
export function BuildTimeline({ undoStack, redoStack, current })
{
    const states = [...undoStack, current, ...[...redoStack].reverse()];
    const currentIndex = undoStack.length;
    return states.map((state, index) =>
    {
        let kind = KINDS.current;
        if (index < currentIndex)
        {
            kind = KINDS.past;
        }
        else if (index > currentIndex)
        {
            kind = KINDS.future;
        }
        return {
            index,
            kind,
            areas: index === FIRST
                ? []
                : ChangedAreas(states[index - NEXT], state),
            label: index === FIRST
                ? null
                : StepLabelOf(states[index - NEXT]),
        };
    });
}

/** How many undos or redos reach this entry from the current one; none for an unknown one. */
export function StepsFor(entries, index)
{
    const currentAt = entries.findIndex((entry) => entry.kind === KINDS.current);
    const known = entries.some((entry) => entry.index === index);
    if (!known || currentAt < FIRST)
    {
        return {
            undo: NONE,
            redo: NONE,
        };
    }
    return {
        undo: Math.max(NONE, currentAt - index),
        redo: Math.max(NONE, index - currentAt),
    };
}
