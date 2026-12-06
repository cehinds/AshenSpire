// Step back and Restart from here, by deterministic replay. Step back rebuilds the fight from its
// start and replays every command but the last, with each live edit put back where it was made;
// edits made after the target point are dropped, so Studio and the fight agree. Restart from here
// saves the fight as it stands as a replay, so it can be played again from there later.
import config from './playRewind.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { LeadPatches, StepBackBlockedByKeep } from './liveEditModel.js';
import { PhaseStartOf } from './bossPhases.js';
import {
    FinishRewind,
    KeptAt,
    BaselineValueOf,
    KeptActions,
    RevertedActions,
    LiveJournal,
    SessionBaselines,
    PrepareRewind,
} from './liveEditState.js';
import { RestoreRecordsAt } from './liveEditActions.js';
import {
    ObservePlayDebug,
    PlayDebugState,
    SendToGame,
    SetPlayDebugQuiet,
} from './playDebugChannel.js';
import {
    CurrentRecording,
    HasRecording,
    LastGatedIndex,
    RecordedCount,
    TruncateRecording,
} from './replayRecorder.js';
import { SetBreakpointsReplaying } from './breakpointHits.js';
import { IsReplaying, PlayReplay } from './replayPlayer.js';
import { SessionState } from './fightSession.js';
import { ReplaySteps } from './replayStream.js';
import { SessionReplayRecord } from './sessionReplay.js';
import { AddReplay } from './replayStore.js';

const TEXT_ROOT = 'workspaceHosted.rewind';
const NONE = 0;
const ONE_STEP = 1;
const listeners = new Set();
const state = SessionState('rewind', () => (
    {
        backs: NONE,
        lastTarget: null,
        full: null,
        rebuilding: false,
    }
));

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

// Why the fight cannot be rebuilt at `target` commands now, as a words key, or null when it can.
function rewindWhyNot(target)
{
    if (!PlayDebugState().ready)
    {
        return 'notConnected';
    }
    if (state.rebuilding || IsReplaying())
    {
        return 'rebuilding';
    }
    if (!HasRecording() || target < NONE)
    {
        return 'nothingToUndo';
    }
    if (StepBackBlockedByKeep(target + ONE_STEP, KeptAt()))
    {
        return 'beforeKeep';
    }
    return RecordedCount() > config.limits.maxCommands
        ? 'tooLong'
        : null;
}

/** Why Step back cannot run now, as a words key, or null when it can. */
export function StepBackWhyNot()
{
    const why = rewindWhyNot(LastGatedIndex());
    if (why)
    {
        return why;
    }
    return backsUsed() >= config.limits.maxStepsBack
        ? 'limit'
        : null;
}

/** Why the fight cannot jump back to the start of a boss phase now, or null when it can. */
export function JumpToPhaseWhyNot(enemyId, index)
{
    const start = PhaseStartOf(enemyId, index);
    if (start === null)
    {
        return 'phaseUnknown';
    }
    if (start >= RecordedCount())
    {
        return 'phaseHere';
    }
    return rewindWhyNot(start);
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
        baselines: SessionBaselines(),
        keptActions: KeptActions(),
        revertedActions: RevertedActions(),
    };
}

// The checkpoint a point would restore: the last multiple of the interval at or before it.
function checkpointIndex(target)
{
    const every = config.checkpoints.everyCommands;
    return target - (target % every);
}

// Asks the game to mount the fight as it was after `target` commands from its checkpoint, playing
// the commands after it there; resolves true when it did, false when Studio must reload instead.
function requestCheckpoint(recording, target, prepared, everyEdit)
{
    if (!config.checkpoints.enabled)
    {
        return Promise.resolve(false);
    }
    const index = checkpointIndex(target);
    const lead = LeadPatches(everyEdit, index, protocol.patch.kinds, BaselineValueOf);
    const record = replayRecord(recording, target, prepared.journal);
    return new Promise((resolve) =>
    {
        const timer = setTimeout(() => finish(false), config.checkpoints.restoreTimeoutMs);
        const forget = ObservePlayDebug((kind) =>
        {
            if (kind === protocol.rewind.toStudio.restored)
            {
                finish(true);
            }
            if (kind === protocol.rewind.toStudio.none)
            {
                finish(false);
            }
        });
        function finish(restored)
        {
            clearTimeout(timer);
            forget();
            resolve(restored);
        }
        TruncateRecording(index);
        SendToGame(protocol.rewind.toGame.restore, {
            target,
            index,
            steps: [
                ...(lead.length > NONE
                    ? [{ patch: lead }]
                    : []),
                ...ReplaySteps(record, target, index),
            ],
        });
    });
}

function finishRebuild(prepared)
{
    state.rebuilding = false;
    FinishRewind(prepared.records);
    notify();
}

// Output and the breakpoints ignore what the game does while the fight is put back: both come
// on for the work and go off again however it ends, for the checkpoint and the reload alike.
async function ReconstructionScope(work)
{
    SetPlayDebugQuiet(true);
    SetBreakpointsReplaying(true);
    try
    {
        return await work();
    }
    finally
    {
        SetPlayDebugQuiet(false);
        SetBreakpointsReplaying(false);
    }
}

function reloadAndReplay(recording, target, prepared)
{
    return new Promise((resolve) =>
    {
        PlayReplay(replayRecord(recording, target, prepared.journal), target, {
            allowZero: true,
            quiet: true,
            onDone: resolve,
        });
    });
}

// Rebuilds the fight at the point after `target` commands: mounted in the page from a checkpoint
// when the game has one, else by loading the game again and playing the fight from its start.
async function rebuildAt(recording, target)
{
    state.rebuilding = true;
    const everyEdit = LiveJournal();
    const prepared = PrepareRewind(target);
    RestoreRecordsAt(prepared.records);
    notify();
    try
    {
        await ReconstructionScope(async () =>
        {
            const mounted = await requestCheckpoint(recording, target, prepared, everyEdit);
            return mounted || reloadAndReplay(recording, target, prepared);
        });
    }
    catch (error)
    {
        state.rebuilding = false;
        notify();
        throw error;
    }
    finishRebuild(prepared);
}

function remember(recording, target, counted)
{
    state.full ??= {
        recording,
        journal: LiveJournal(),
    };
    if (counted)
    {
        state.backs += 1;
    }
    state.lastTarget = target;
}

/** Undoes the last command by replaying the fight without it; it stays paused at that point. */
export function StepBack()
{
    if (StepBackWhyNot())
    {
        return;
    }
    const recording = CurrentRecording();
    const target = LastGatedIndex();
    remember(recording, target, true);
    say('stepBack');
    rebuildAt(recording, target);
}

/** Rebuilds the fight just after a boss phase began, from a checkpoint or by replay. */
export function JumpToPhaseStart(enemyId, index)
{
    if (JumpToPhaseWhyNot(enemyId, index))
    {
        return;
    }
    const recording = CurrentRecording();
    const target = PhaseStartOf(enemyId, index);
    remember(recording, target, false);
    say('phaseJump', {
        n: index + ONE_STEP,
        at: target,
    });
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
    const saved = AddReplay(SessionReplayRecord(
        {
            name: words('restartName', { count }),
            notes: words('restartNotes'),
            created: new Date().toISOString(),
        },
        recording,
    ));
    say('restartSaved', { name: saved.name });
    rebuildAt(recording, count);
}
