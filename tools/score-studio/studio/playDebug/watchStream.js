// Feeds the Watch pane from the game's snapshots and clears it when a new fight starts.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { ObservePlayDebug } from './playDebugChannel.js';
import {
    ResetWatch,
    SetWatchSnapshot,
} from './watchState.js';

const { toStudio } = protocol.watch;

/** Starts reading snapshots. Call once. */
export function InstallWatchStream()
{
    ObservePlayDebug((kind, payload) =>
    {
        if (kind === toStudio.fight || kind === protocol.toStudio.ready)
        {
            ResetWatch();
            return;
        }
        if (kind === toStudio.snapshot)
        {
            SetWatchSnapshot(payload.state);
        }
    });
}
