// Studio's half of the debug bridge: it listens to the Playtest frame's game, turns the stream
// into Output lines, keeps the debugger's state, and sends Pause, Step and Run. Messages are
// src/dev/studioDebugProtocol.json; docs/score-studio/PLAYTEST-DEBUGGER.md lists them.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import config from './playDebug.json' with { type: 'json' };
import rewindConfig from './playRewind.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import {
    CauseText,
    CommandEntries,
    DroppedEntry,
    EventEntries,
    HeldEntry,
    NoteEntry,
} from './playDebugRows.js';
import { StartFightSession } from './fightSession.js';
import { DomEvent } from '../kit/dom.js';

const { toGame, toStudio, modes, causeRef } = protocol;

/** The live Game rules messages (configChanged, debugOption, configEdit) and the debug option names. */
export const LiveConfigMessages = protocol.liveConfig;

/** The message a game sends when a quick fight cannot open, and the reasons it gives. */
export const LaunchMessages = protocol.launch;
const NO_COUNT = 0;
const state = {
    ready: false,
    mode: modes.running,
    permits: NO_COUNT,
    held: NO_COUNT,
};
const listeners = new Set();
const readyListeners = new Set();
const observers = new Set();
// Output line ids by held command id and by cause id, so rows can be dropped and linked.
const heldLines = new Map();
const causeLines = new Map();
let installed = false;
let quiet = false;

function frameWindow()
{
    return document.getElementById(config.frameId)?.contentWindow ?? null;
}

function isFromGame(event)
{
    const data = event.data;
    const gameWindow = frameWindow();
    return Boolean(gameWindow)
        && event.source === gameWindow
        && event.origin === globalThis.location.origin
        && data?.channel === protocol.channel
        && data.version === protocol.version;
}

function notify()
{
    listeners.forEach((listener) => listener({ ...state }));
}

function send(kind, payload)
{
    frameWindow()?.postMessage(
        {
            channel: protocol.channel,
            version: protocol.version,
            kind,
            payload,
        },
        globalThis.location.origin,
    );
}

function write(entries)
{
    if (quiet)
    {
        return [];
    }
    return entries.map((entry) => OutputLog.Add(entry));
}

function withCause(entry, info, combat)
{
    if (!info)
    {
        return entry;
    }
    return {
        ...entry,
        cause: {
            id: info.id,
            combat: combat ?? null,
            text: CauseText(info.parent),
            parentLine: causeLines.get(info.rowId) ?? null,
        },
    };
}

function onCommand(payload)
{
    if (payload.heldId !== null && payload.heldId !== undefined)
    {
        OutputLog.Remove(heldLines.get(payload.heldId));
        heldLines.delete(payload.heldId);
    }
    const [line] = write(
        CommandEntries(payload, Date.now()).map((entry) => (
            {
                ...entry,
                cause: {
                    id: payload.causeId ?? null,
                    combat: payload[causeRef.combatField] ?? null,
                },
            }
        )),
    );
    if (line && payload.causeId)
    {
        causeLines.set(payload.causeId, line.id);
    }
}

function onEvents(payload)
{
    EventEntries(payload, Date.now()).forEach((entry, index) =>
    {
        const info = payload.causes?.[index];
        const [line] = write([withCause(entry, info, payload[causeRef.combatField])]);
        if (info && line)
        {
            causeLines.set(info.id, line.id);
        }
    });
}

function onDropped(payload)
{
    OutputLog.Remove(heldLines.get(payload.id));
    heldLines.delete(payload.id);
    write([DroppedEntry(payload, Date.now())]);
}

function onHeld(payload)
{
    const [line] = write([HeldEntry(payload, Date.now())]);
    if (line)
    {
        heldLines.set(payload.id, line.id);
    }
}

function noteChange(before, after)
{
    const time = Date.now();
    if (after.mode !== before.mode)
    {
        write([NoteEntry(after.mode, time)]);
        return;
    }
    if (after.permits > before.permits)
    {
        write([NoteEntry('stepArmed', time)]);
    }
}

function onReady()
{
    state.ready = true;
    state.mode = modes.running;
    state.permits = NO_COUNT;
    state.held = NO_COUNT;
    heldLines.clear();
    causeLines.clear();
    send(toGame.hello, {
        badgeText: StudioText(config.hello.badgeKey),
        checkpointEvery: rewindConfig.checkpoints.enabled
            ? rewindConfig.checkpoints.everyCommands
            : NO_COUNT,
    });
    write([NoteEntry('connected', Date.now())]);
    readyListeners.forEach((listener) => listener());
    notify();
}

function onState(payload)
{
    const before = { ...state };
    Object.assign(state, payload);
    noteChange(before, state);
    notify();
}

// A key pressed inside the game runs through Studio's own key table, as if pressed here.
function onKey(payload)
{
    document.body.dispatchEvent(new KeyboardEvent(DomEvent.KeyDown, {
        ...payload,
        bubbles: true,
        cancelable: true,
    }));
}

const handlers = {
    [toStudio.key]: onKey,
    [toStudio.ready]: onReady,
    [toStudio.state]: onState,
    [toStudio.command]: onCommand,
    [toStudio.events]: onEvents,
    [toStudio.held]: onHeld,
    [toStudio.dropped]: onDropped,
};

/** Adds handlers for more message kinds, so a feature need not edit this file. */
export function RegisterPlayDebugHandlers(more)
{
    Object.assign(handlers, more);
}

/** Sends one message to the game in the Playtest frame; nothing happens until it has loaded. */
export function SendToGame(kind, payload)
{
    send(kind, payload);
}

/** The Output line that shows the event or command with this cause id, or null. */
export function OutputLineOfCause(causeId)
{
    return causeLines.get(causeId) ?? null;
}

/** Calls the listener each time a game connects; returns the remover. */
export function OnPlayDebugReady(listener)
{
    readyListeners.add(listener);
    return () => readyListeners.delete(listener);
}

/** The Playtest frame's element, or null while the pane is closed. */
export function GameFrameElement()
{
    return document.getElementById(config.frameId);
}

/** Starts listening to the game in the Playtest frame; safe to call twice. */
export function InstallPlayDebug()
{
    if (installed)
    {
        return;
    }
    installed = true;
    globalThis.addEventListener(DomEvent.Message, (event) =>
    {
        if (isFromGame(event))
        {
            const { kind, payload } = event.data;
            if (kind === protocol.watch.toStudio.fight && !quiet)
            {
                StartFightSession();
            }
            handlers[kind]?.(payload);
            observers.forEach((observer) => observer(kind, payload));
        }
    });
}

/**
 * Calls `observer(kind, payload)` for every message the game sends, after Studio has handled it.
 * Breakpoints, Watch and replays read the stream this way; returns the remover.
 */
export function ObservePlayDebug(observer)
{
    observers.add(observer);
    return () => observers.delete(observer);
}

/** Sends the game a message of the protocol; does nothing until the game has connected. */
export function SendPlayDebug(kind, payload)
{
    if (state.ready)
    {
        send(kind, payload);
    }
}

/** The debugger's state: { ready, mode, permits, held }. */
export function PlayDebugState()
{
    return { ...state };
}

/** Calls the listener with the new state whenever it changes; returns the remover. */
export function SubscribePlayDebug(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Holds every command before it starts. Does nothing until the game has connected. */
export function PausePlayDebug()
{
    if (state.ready && state.mode === modes.running)
    {
        send(toGame.pause);
    }
}

/** Lets one command through, then pauses again. */
export function StepPlayDebug()
{
    if (state.ready && state.mode === modes.paused)
    {
        send(toGame.step);
    }
}

/** Resumes the game. Returns false when it was not paused, so the caller can start it instead. */
export function RunPlayDebug()
{
    if (!state.ready || state.mode !== modes.paused)
    {
        return false;
    }
    send(toGame.run);
    return true;
}

/** Pauses a running game, or resumes a paused one. */
export function TogglePausePlayDebug()
{
    if (!RunPlayDebug())
    {
        PausePlayDebug();
    }
}

/**
 * While on, the game's stream is not written to Output: a rewind shows one row of its own
 * instead.
 */
export function SetPlayDebugQuiet(on)
{
    quiet = on;
}
