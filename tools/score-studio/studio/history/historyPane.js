// The History pane: the undo and redo stacks as a timeline. Pressing an entry jumps to that state.
import { StudioText } from '../../studioText.js';
import { HistoryRevision, HistorySnapshots, StepHistory } from '../history.js';
import { CreateHistoryView } from './historyView.js';

/** The pane's content: standard Create(context) for a feature's module. */
export function Create(context)
{
    return CreateHistoryView({
        document: context.document,
        text: StudioText,
        getSnapshots: HistorySnapshots,
        getRevision: HistoryRevision,
        step: StepHistory,
        onEvent: context.onEvent,
        events: context.events,
    });
}
