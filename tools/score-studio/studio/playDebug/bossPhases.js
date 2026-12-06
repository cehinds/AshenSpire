// Where each boss phase began: the number of commands the fight had run when a snapshot first
// showed the phase as fired. The scrubber in Watch jumps back to that point. It reads the game's
// snapshots and Studio's own recording, and forgets starts the fight has gone back past.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { SessionState } from './fightSession.js';
import { ObservePlayDebug } from './playDebugChannel.js';
import { RecordedCount, SubscribeRecording } from './replayRecorder.js';

const { watch } = protocol;
const session = SessionState('bossPhases', () => ({ starts: new Map() }));
const listeners = new Set();
let installed = false;

function keyOf(enemyId, index)
{
    return `${enemyId}:${index}`;
}

function notify()
{
    listeners.forEach((listener) => listener());
}

function noteSnapshot(snapshot)
{
    let changed = false;
    (snapshot?.state?.sides ?? [])
        .filter((side) => side.role === watch.snapshot.enemies.role)
        .forEach((side) => (side.phases ?? []).forEach((phase, index) =>
        {
            const key = keyOf(side.id, index);
            if (phase.fired && !session.starts.has(key))
            {
                session.starts.set(key, RecordedCount());
                changed = true;
            }
        }));
    return changed;
}

// The fight went back: a phase that began after the point has not begun.
function forgetLater()
{
    const count = RecordedCount();
    let changed = false;
    [...session.starts.entries()].filter(([, at]) => at > count).forEach(([key]) =>
    {
        session.starts.delete(key);
        changed = true;
    });
    return changed;
}

/** Starts watching snapshots and the recording. Safe to call once at start. */
export function InstallBossPhases()
{
    if (installed)
    {
        return;
    }
    installed = true;
    ObservePlayDebug((kind, payload) =>
    {
        if (kind === watch.toStudio.fight)
        {
            session.starts.clear();
            notify();
            return;
        }
        if (kind === watch.toStudio.snapshot && noteSnapshot(payload))
        {
            notify();
        }
    });
    SubscribeRecording(() =>
    {
        if (forgetLater())
        {
            notify();
        }
    });
}

/** The command count at which this phase began, or null when it has not or it is not known. */
export function PhaseStartOf(enemyId, index)
{
    return session.starts.get(keyOf(enemyId, index)) ?? null;
}

/** Calls the listener when a phase start is found or forgotten; returns the remover. */
export function SubscribePhaseStarts(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}
