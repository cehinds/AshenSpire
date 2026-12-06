// Records the fight on screen as the game plays it: its seed and address, and every command in
// order with the digest of its events. Save replay turns the recording into a replay record.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };
import { AddressParts } from './replayAddress.js';
import {
    CreateCollector,
    IsGatedIntent,
} from './replayCollector.js';
import { ObservePlayDebug } from './playDebugChannel.js';
import { SessionState } from './fightSession.js';

const listeners = new Set();
const NONE = 0;
// The count of commands belongs to the fight's session, so a new fight reads 0 at once, whatever
// order the listeners run in.
const session = SessionState('recorder', () => ({
    fight: null,
    collector: CreateCollector(),
}));

function frameAddress()
{
    return document.getElementById(config.replay.frameId)?.src ?? '';
}

function notify()
{
    listeners.forEach((listener) => listener());
}

function onMessage(kind, payload)
{
    if (kind === protocol.watch.toStudio.fight)
    {
        session.collector.Reset();
        session.fight = {
            seed: String(payload.seed),
            ...AddressParts(frameAddress()),
        };
        notify();
        return;
    }
    if (session.collector.Feed(kind, payload))
    {
        notify();
    }
}

/** Starts recording the game's fights. Call once. */
export function InstallReplayRecorder()
{
    ObservePlayDebug(onMessage);
}

/** Calls the listener whenever the recording grows or a new fight starts; returns the remover. */
export function SubscribeRecording(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** How many commands the fight on screen has run. */
export function RecordedCount()
{
    return session.collector.Commands().length;
}

/** The fight so far as { seed, setup, params, commands, checks }, or null before a fight. */
export function CurrentRecording()
{
    if (!session.fight)
    {
        return null;
    }
    const commands = session.collector.Commands();
    return {
        ...session.fight,
        commands: commands.map((command) => command.intent),
        checks: commands.map((command) => command.digest),
    };
}

/** The index of the last command a player stepped (not an ungated one), or -1 when none. */
export function LastGatedIndex()
{
    return session.collector.Commands().findLastIndex((command) => IsGatedIntent(command.intent));
}

/** True when a recording has at least one command. */
export function HasRecording()
{
    return session.fight !== null && session.collector.Commands().length > NONE;
}

/** Keeps the first `count` commands: the fight is being put back to that point. */
export function TruncateRecording(count)
{
    session.collector.Truncate(count);
    notify();
}
