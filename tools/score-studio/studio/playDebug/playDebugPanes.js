// Installs Breakpoints, Watch and Replays: starts reading the game's stream for each and lists the
// pane bodies the workspace draws. One place, so the hosted install needs a single line.
import config from './playWatch.json' with { type: 'json' };
import { HostElement } from '../workspace/hosted/hostElement.js';
import { InstallBreakpointHits } from './breakpointHits.js';
import { CreateBreakpointsPane } from './breakpointsPane.js';
import { InstallReplayPlayer } from './replayPlayer.js';
import { InstallReplayRecorder } from './replayRecorder.js';
import { WireReplayImportExport } from './replayImportExport.js';
import { CreateReplaysPane } from './replaysPane.js';
import { InstallWatchStream } from './watchStream.js';
import { CreateWatchPane } from './watchPane.js';

const { panes } = config;
const Creators = new Map([
    [panes.breakpoints, CreateBreakpointsPane],
    [panes.watch, CreateWatchPane],
    [panes.replays, CreateReplaysPane],
]);

/** Starts the debugger's readers. Call once, after the stream's channel is installed. */
export function InstallPlayWatch()
{
    InstallReplayRecorder();
    InstallBreakpointHits();
    InstallReplayPlayer();
    InstallWatchStream();
    WireReplayImportExport();
}

/** True for the pane ids this module draws. */
export function IsDebugPane(id)
{
    return Creators.has(id);
}

/** Fills a pane body with its content. */
export function DrawDebugPane(body, id)
{
    HostElement(id, Creators.get(id)(), body, { created: true });
}
