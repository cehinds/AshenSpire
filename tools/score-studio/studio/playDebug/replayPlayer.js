// Plays a replay in the Playtest pane: reloads the game at the replay's seed and setup, hands it
// the recorded commands once its fight shows, and judges the result by the digest of each
// command's events. The game stays paused at the chosen step. Breakpoints sleep while it plays.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };
import debugConfig from './playDebug.json' with { type: 'json' };
import hosted from '../workspace/config/hosted.json' with { type: 'json' };
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { RevealPane } from '../workspace/hosted/revealPane.js';
import { SetBreakpointsReplaying } from './breakpointHits.js';
import { ObservePlayDebug, SendPlayDebug } from './playDebugChannel.js';
import { WithDebugFlag } from './playDebugFlag.js';
import { CurrentRecording } from './replayRecorder.js';
import { ReplayAddress, StoreReplayBaselines } from './replayAddress.js';
import { ReplayWords } from './playWatchWords.js';
import { ReplaySteps } from './replayStream.js';
import { CreateReplayWatchdog } from './replayWatchdog.js';
import {
    AdoptReplay,
    ClearReplayLoad,
    MarkReplayLoad,
    ReleaseReplayHold,
} from './liveEditState.js';
import { ShowAdoptedRecords } from './liveEditActions.js';
import { BaselineLookup, CarriedBaselinePatches, LeadPatches } from './liveEditModel.js';

const { toGame, watch } = protocol;
const { replay } = config;
const MIN_STEP = 1;
const NO_COMMANDS = 0;
const NO_DIFFERENCE = 0;
const SOURCE = 'game';
const state = { pending: null };
const watchdog = CreateReplayWatchdog({
    startMs: replay.startTimeoutMs,
    progressMs: replay.progressTimeoutMs,
    onGiveUp: () =>
    {
        finish();
        ReleaseReplayHold();
    },
});

function frame()
{
    return document.getElementById(replay.frameId);
}

function note(key, tokens)
{
    if (state.pending?.quiet)
    {
        return;
    }
    OutputLog.Add({
        level: debugConfig.levels.info,
        source: SOURCE,
        message: ReplayWords(key, tokens),
        time: Date.now(),
        unique: true,
    });
}

function finish()
{
    watchdog.Stop();
    const done = state.pending?.onDone;
    state.pending = null;
    SetBreakpointsReplaying(false);
    ClearReplayLoad();
    done?.();
}

// The records and definitions the fight must start with: the state at command 0 and the
// baselines the replay carries. The game installs them before it builds the fight.
function startPatchesOf(record)
{
    const journalLead = LeadPatches(
        record.patches ?? [],
        NO_COMMANDS,
        protocol.patch.kinds,
        BaselineLookup(record.baselines),
    );
    return [
        ...journalLead,
        ...CarriedBaselinePatches(record.baselines, journalLead, protocol.patch.kinds),
    ];
}

function load(record)
{
    const element = frame();
    const base = element.dataset.src || element.getAttribute('src') || '';
    const flag = StoreReplayBaselines(window.sessionStorage, startPatchesOf(record));
    const address = WithDebugFlag(ReplayAddress(base, record, flag));
    const joiner = address.includes('?')
        ? '&'
        : '?';
    element.src = `${address}${joiner}${replay.reloadParam}=${Date.now()}`;
}

function startPlaying()
{
    const { record, count } = state.pending;
    state.pending.sent = true;
    watchdog.Progress();
    SendPlayDebug(toGame.hello, {
        badgeText: ReplayWords('badge', {
            step: count,
            count: record.commands.length,
        }),
    });
    SendPlayDebug(watch.toGame.replay, { commands: ReplaySteps(record, count) });
}

// The 1-based number of the first command whose events differ from the recording, or none.
function firstDifference(record, count)
{
    const recorded = CurrentRecording()?.checks ?? [];
    for (let at = NO_COMMANDS; at < count; at += 1)
    {
        if (recorded[at] !== record.checks[at])
        {
            return at + MIN_STEP;
        }
    }
    return NO_DIFFERENCE;
}

function judge()
{
    const { record, count } = state.pending;
    if (!record.checks?.length)
    {
        note('paused', {
            step: count,
            count: record.commands.length,
        });
        return;
    }
    const step = firstDifference(record, count);
    if (step === NO_DIFFERENCE)
    {
        note('matched', { count });
        return;
    }
    note('diverged', { step });
}

// A rewind keeps its own journal; a replay someone loads brings its edits with it.
function seedJournal({ record, count, quiet })
{
    if (!quiet)
    {
        ShowAdoptedRecords(AdoptReplay(record, count));
    }
}

function onMessage(kind)
{
    if (!state.pending)
    {
        return;
    }
    if (kind === watch.toStudio.fight && !state.pending.sent)
    {
        startPlaying();
        return;
    }
    if (kind === protocol.toStudio.command && state.pending.sent)
    {
        watchdog.Progress();
        return;
    }
    if (kind === watch.toStudio.replayDone)
    {
        const played = state.pending;
        judge();
        finish();
        seedJournal(played);
    }
}

/** Starts listening for the game's fight and its replay being done. Call once. */
export function InstallReplayPlayer()
{
    ObservePlayDebug(onMessage);
}

/**
 * Plays the commands from `from` up to `count` of `record` in the game that is already showing the
 * fight at `from` (a checkpoint was mounted), after `leadingSteps`. No reload; the game stays
 * paused.
 */
export function PlayReplayFrom(record, from, count, leadingSteps, options = {})
{
    finish();
    state.pending = {
        record,
        count,
        sent: true,
        quiet: Boolean(options.quiet),
        onDone: options.onDone,
    };
    SetBreakpointsReplaying(true);
    watchdog.Progress();
    SendPlayDebug(toGame.hello, {
        badgeText: ReplayWords('badge', {
            step: count,
            count: record.commands.length,
        }),
    });
    SendPlayDebug(watch.toGame.replay, {
        commands: [...leadingSteps, ...ReplaySteps(record, count, from)],
    });
}

/** True while a replay is loading or playing. */
export function IsReplaying()
{
    return state.pending !== null;
}

/** Plays `record` up to `step` commands (all when more) and leaves the game paused there. */
export function PlayReplay(record, step, options = {})
{
    const wanted = Number(step);
    const lowest = options.allowZero
        ? NO_COMMANDS
        : MIN_STEP;
    const explicit = Number.isFinite(wanted) && (wanted !== NO_COMMANDS || options.allowZero);
    const count = Math.min(
        Math.max(
            explicit
                ? wanted
                : record.commands.length,
            lowest,
        ),
        record.commands.length,
    );
    finish();
    if (!options.quiet)
    {
        MarkReplayLoad();
    }
    state.pending = {
        record,
        count,
        sent: false,
        quiet: Boolean(options.quiet),
        onDone: options.onDone,
    };
    SetBreakpointsReplaying(true);
    watchdog.WaitForFight(() =>
    {
        finish();
        ReleaseReplayHold();
        note('needsGame');
    });
    RevealPane(hosted.play.pane);
    note('playing', {
        name: record.name,
        step: count,
        count: record.commands.length,
    });
    load(record);
}
