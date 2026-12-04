// The History pane's content: the timeline list, drawn at once and again when history changes.
// No Studio imports. A press on a list drawn before the last change redraws instead of stepping.
import { BuildHistoryList } from './historyList.js';
import { BuildTimeline, StepsFor } from './historyTimeline.js';
import table from './historyTimeline.json' with { type: 'json' };

/**
 * deps: { document, text, getSnapshots(), getRevision(), step({ undo, redo }), onEvent, events }.
 * Returns the pane element; its Dispose stops listening.
 */
export function CreateHistoryView(deps)
{
    const root = deps.document.createElement(table.view.listTag);
    root.className = table.view.paneClass;
    let drawnRevision = null;
    let entries = [];
    let isQueued = false;
    const draw = () =>
    {
        entries = BuildTimeline(deps.getSnapshots());
        drawnRevision = deps.getRevision();
        root.replaceChildren(BuildHistoryList({
            document: deps.document,
            text: deps.text,
            entries,
            onPick: (index) =>
            {
                if (drawnRevision !== deps.getRevision())
                {
                    draw();
                    return;
                }
                deps.step(StepsFor(entries, index));
            },
        }));
    };
    const stop = deps.onEvent(deps.events.history, () =>
    {
        if (isQueued)
        {
            return;
        }
        isQueued = true;
        queueMicrotask(() =>
        {
            isQueued = false;
            if (root.Dispose)
            {
                draw();
            }
        });
    });
    root.Dispose = () =>
    {
        stop();
        root.Dispose = null;
    };
    draw();
    return root;
}
