// A replay record of the fight on screen, so every place that saves one stores the same things.
import { ReplayRecordOf } from './replayStream.js';
import { KeptActions, LiveJournal, RevertedActions, SessionBaselines } from './liveEditState.js';

/**
 * The replay to store for the live fight: its edits, baselines, the actions Keep settled and the
 * ones Revert all took back.
 */
export function SessionReplayRecord(details, recording)
{
    return ReplayRecordOf(
        details,
        recording,
        LiveJournal(),
        SessionBaselines(),
        KeptActions(),
        RevertedActions(),
    );
}
