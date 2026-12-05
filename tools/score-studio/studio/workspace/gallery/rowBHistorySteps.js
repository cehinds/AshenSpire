// The steps the Undo and Redo drop-downs list: pure, from the History pane's timeline entries.
// Picking a step means that many undos (or redos) in one go, which StepsFor works out.
import timeline from '../../history/historyTimeline.json' with { type: 'json' };
import { StepsFor } from '../../history/historyTimeline.js';

const FIRST = 1;
const NONE = 0;

function stepRows(entries, labelAt, targetAt, count)
{
    return Array.from({ length: count }, (unused, offset) =>
    {
        const step = offset + FIRST;
        return {
            labelIndex: labelAt(step),
            steps: StepsFor(entries, targetAt(step)),
        };
    });
}

/**
 * The recent undo and redo steps, nearest first, at most `cap` of each:
 * { undo: [{ labelIndex, steps: { undo, redo } }], redo: [...] }. labelIndex is the entry whose
 * name says what the step changes.
 */
export function HistoryMenuSteps(entries, cap)
{
    const currentAt = entries.findIndex(entry => entry.kind === timeline.kinds.current);
    if (currentAt < NONE)
    {
        return {
            undo: [],
            redo: [],
        };
    }
    const undoCount = Math.min(cap, currentAt);
    const redoCount = Math.min(cap, entries.length - FIRST - currentAt);
    return {
        undo: stepRows(
            entries,
            step => currentAt - step + FIRST,
            step => currentAt - step,
            undoCount,
        ),
        redo: stepRows(
            entries,
            step => currentAt + step,
            step => currentAt + step,
            redoCount,
        ),
    };
}
