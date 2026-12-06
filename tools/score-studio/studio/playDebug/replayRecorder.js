// Records the fight on screen as the game plays it: its seed and address, and every command in
// order with the digest of its events. Save replay turns the recording into a replay record.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playWatch.json' with { type: 'json' };
import { AddressParts } from './replayAddress.js';
import { CreateCollector } from './replayCollector.js';
import { ObservePlayDebug } from './playDebugChannel.js';

const collector = CreateCollector();
const listeners = new Set();
const NONE = 0;
let fight = null;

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
        collector.Reset();
        fight = {
            seed: String(payload.seed),
            ...AddressParts(frameAddress()),
        };
        notify();
        return;
    }
    if (collector.Feed(kind, payload))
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
    return collector.Commands().length;
}

/** The fight so far as { seed, setup, params, commands, checks }, or null before a fight. */
export function CurrentRecording()
{
    if (!fight)
    {
        return null;
    }
    const commands = collector.Commands();
    return {
        ...fight,
        commands: commands.map((command) => command.intent),
        checks: commands.map((command) => command.digest),
    };
}

/** True when a recording has at least one command. */
export function HasRecording()
{
    return fight !== null && collector.Commands().length > NONE;
}

/** Keeps the first `count` commands: the fight is being put back to that point. */
export function TruncateRecording(count)
{
    collector.Truncate(count);
    notify();
}
