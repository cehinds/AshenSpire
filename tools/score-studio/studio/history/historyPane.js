// The History pane: the undo and redo stacks as a timeline. Pressing an entry steps to that state.
// The pane polls a revision number and draws again only when it changed.
import table from './historyTimeline.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { RegisterPaneFactory } from '../dock/paneFactories.js';
import { HistoryRevision, HistorySnapshots, StepHistory } from '../history.js';
import { BuildHistoryList } from './historyList.js';
import { BuildTimeline, StepsFor } from './historyTimeline.js';

function buildPane()
{
    const root = document.createElement(table.view.listTag);
    root.className = table.view.paneClass;
    let drawnRevision = null;
    let entries = [];
    const draw = () =>
    {
        entries = BuildTimeline(HistorySnapshots());
        root.replaceChildren(BuildHistoryList({
            document,
            text: StudioText,
            entries,
            onPick: (index) =>
            {
                StepHistory(StepsFor(entries, index));
                draw();
            },
        }));
        drawnRevision = HistoryRevision();
    };
    const timer = setInterval(
        () =>
        {
            if (root.isConnected && drawnRevision !== HistoryRevision())
            {
                draw();
            }
        },
        table.refreshMs,
    );
    root.Dispose = () => clearInterval(timer);
    draw();
    return root;
}

export function Wire()
{
    RegisterPaneFactory(table.factory, buildPane);
}
