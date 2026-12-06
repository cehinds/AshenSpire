// Step back and Restart from here, by deterministic replay. Step back rebuilds the fight from its
// start and replays every command but the last, with each live edit put back where it was made;
// edits made after the target point are dropped, so Studio and the fight agree. Restart from here
// saves the fight as it stands as a replay, so it can be played again from there later.
import config from './playRewind.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import { StepBackBlockedByKeep } from './liveEditModel.js';
import {
    FinishRewind,
    KeptAt,
    LiveJournal,
    PrepareRewind,
} from './liveEditState.js';
import { RestoreRecordsAt } from './liveEditActions.js';
import { PlayDebugState, SetPlayDebugQuiet } from './playDebugChannel.js';
import { CurrentRecording, HasRecording, RecordedCount } from './replayRecorder.js';
import { IsReplaying, PlayReplay } from './replayPlayer.js';
import { AddReplay } from './replayStore.js';

const TEXT_ROOT = 'workspaceHosted.rewind';
const NONE = 0;
const listeners = new Set();
const state = {
    backs: NONE,
    lastTarget: null,
    full: null,
};

function notify()
{
    listeners.forEach((listener) => listener());
}

/** Calls the listener when a rebuild starts or ends (the buttons repaint); returns the remover. */
export function SubscribeRewind(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function say(key, tokens)
{
    OutputLog.Add({
        level: config.outputLevel,
        source: config.outputSource,
        message: words(key, tokens),
        time: Date.now(),
    });
}

function backsUsed()
{
    // A command played after stepping back starts the count again (not while the fight is rebuilt).
    if (state.lastTarget !== null && !IsReplaying() && RecordedCount() > state.lastTarget)
    {
        state.backs = NONE;
        state.lastTarget = null;
        state.full = null;
    }
    return state.backs;
}

/** Why Step back cannot run now, as a words key, or null when it can. */
export function StepBackWhyNot()
{
    if (!PlayDebugState().ready)
    {
        return 'notConnected';
    }
    if (IsReplaying())
    {
        return 'rebuilding';
    }
    if (!HasRecording())
    {
        return 'nothingToUndo';
    }
    if (StepBackBlockedByKeep(RecordedCount(), KeptAt()))
    {
        return 'beforeKeep';
    }
    if (RecordedCount() > config.limits.maxCommands)
    {
        return 'tooLong';
    }
    return backsUsed() >= config.limits.maxStepsBack
        ? 'limit'
        : null;
}

/** How many more times Step back may be pressed before a command is played. */
export function StepsBackLeft()
{
    return config.limits.maxStepsBack - backsUsed();
}

function replayRecord(recording, target, journal)
{
    return {
        ...recording,
        commands: recording.commands.slice(NONE, target),
        checks: recording.checks.slice(NONE, target),
        patches: journal,
    };
}

// Rebuilds the fight at the point after `target` commands by replaying them with their live edits.
function rebuildAt(recording, target)
{
    const prepared = PrepareRewind(target);
    RestoreRecordsAt(prepared.records);
    SetPlayDebugQuiet(true);
    PlayReplay(replayRecord(recording, target, prepared.journal), target, {
        allowZero: true,
        quiet: true,
        onDone: () =>
        {
            SetPlayDebugQuiet(false);
            FinishRewind(prepared.records);
            notify();
        },
    });
    notify();
}

/** Undoes the last command by replaying the fight without it; it stays paused at that point. */
export function StepBack()
{
    if (StepBackWhyNot())
    {
        return;
    }
    const recording = CurrentRecording();
    const target = recording.commands.length - 1;
    state.full ??= {
        recording,
        journal: LiveJournal(),
    };
    state.backs += 1;
    state.lastTarget = target;
    say('stepBack');
    rebuildAt(recording, target);
}

/** Plays the fight forward again to where it was before the first Step back. */
export function ReplayForward()
{
    const full = state.full;
    if (!full)
    {
        return;
    }
    PlayReplay(
        replayRecord(full.recording, full.recording.commands.length, full.journal),
        full.recording.commands.length,
    );
}

/** Saves the fight as it stands as a replay and plays it from its start to here, paused. */
export function RestartFromHere()
{
    if (!PlayDebugState().ready || !HasRecording())
    {
        WorkspaceToast(words('nothingToSave'), null);
        return;
    }
    const recording = CurrentRecording();
    const count = recording.commands.length;
    const saved = AddReplay({
        name: words('restartName', { count }),
        notes: words('restartNotes'),
        created: new Date().toISOString(),
        ...recording,
        patches: LiveJournal(),
    });
    say('restartSaved', { name: saved.name });
    rebuildAt(recording, count);
}
