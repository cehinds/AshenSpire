import { scoreItemEntry } from '../../../itemStudio.js';
import { ScoreCardEntry } from '../../cardModel.js';
import { state } from '../../studioState.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { HistoryRevision, RedoLast, UndoLast } from '../../history.js';
import {
    ApplyPendingWeights,
    ApplyWeightEdit,
    DiscardPendingWeights,
    ShownScoring,
} from '../../weightStaging.js';

function read()
{
    return {
        cards: state.cards,
        items: state.items,
        itemRules: state.itemRules,
        scoreCard: ScoreCardEntry,
        scoreItem: scoreItemEntry,
        applied: structuredClone(state.scoring),
        proposal: structuredClone(ShownScoring()),
        baseline: state.repoScoring,
        history: state.undoStack,
        revision: HistoryRevision(),
    };
}

function stage(next)
{
    ApplyWeightEdit(() => Object.assign(state.scoring, next));
}

function subscribe(onChange)
{
    const events = [StudioEventNames.content, StudioEventNames.draft];
    let queued = false;
    const request = () =>
    {
        if (!queued)
        {
            queued = true;
            queueMicrotask(() =>
            {
                queued = false;
                onChange();
            });
        }
    };
    const off = events.map(event => OnStudioEvent(event, request));
    return () => off.forEach(stop => stop());
}

export const StudioBalance = {
    read,
    stage,
    subscribe,
    apply: ApplyPendingWeights,
    discard: DiscardPendingWeights,
    undo: UndoLast,
    redo: RedoLast,
};
