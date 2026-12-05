// The game's half of the Studio debug bridge. It exists only when Score Studio's Playtest opted
// this load in and the parent page is on the same origin; otherwise nothing is installed.
// It watches combat commands through the engine's one dispatch observer and obeys Pause, Step
// and Run. docs/score-studio/PLAYTEST-DEBUGGER.md describes every message.
import protocol from './studioDebugProtocol.json' with { type: 'json' };
import { SetDispatchObserver } from '../engine/dispatchObserver.js';
import {
    CreateGate,
    Verdict,
} from './studioDebugGate.js';
import { SafeData } from './studioDebugSafe.js';

const {
    channel,
    version,
    toGame,
    toStudio,
    modes,
    badge,
    limits,
} = protocol;
const MESSAGE_EVENT = 'message';
const KEY_EVENT = 'keydown';
const CAPTURE = true;
const ID_PREFIX = '#';
const CLASS_PREFIX = '.';
const NO_TEXT = '';
const FIRST_COMMAND = 0;
const NO_EVENTS = 0;
const ungated = new Set(protocol.gate.ungatedIntents);

function envelope(kind, payload)
{
    return {
        channel,
        version,
        kind,
        payload,
    };
}

function hasSameOriginParent(win)
{
    if (!win.parent || win.parent === win)
    {
        return false;
    }
    try
    {
        return win.parent.location.origin === win.location.origin;
    }
    catch
    {
        return false;
    }
}

function keyPayload(event)
{
    return {
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
    };
}

function isForUs(win, event)
{
    const data = event.data;
    return event.source === win.parent
        && event.origin === win.location.origin
        && data?.channel === channel
        && data.version === version;
}

function buildBadge(win, text)
{
    const element = win.document.createElement(badge.tag);
    element.id = badge.id;
    element.textContent = text;
    Object.entries(badge.style).forEach(([name, value]) => element.style.setProperty(name, value));
    return element;
}

// A selector for an element the game may draw again: its id, else its tag and classes.
function selectorOf(element)
{
    if (element.id)
    {
        return `${ID_PREFIX}${element.id}`;
    }
    const classes = [...element.classList].map((name) => `${CLASS_PREFIX}${name}`);
    return `${element.tagName.toLowerCase()}${classes.join(NO_TEXT)}`;
}

// What it takes to start a held command again: the DOM event that began it, when there was one.
function replayOf(win)
{
    const current = win.event;
    const replayable = current
        && protocol.gate.replayEventTypes.includes(current.type)
        && current.target?.isConnected;
    return replayable
        ? {
            target: current.target,
            selector: selectorOf(current.target),
            event: current,
        }
        : null;
}

function startAgain(win, replay)
{
    const { event, selector } = replay;
    const target = replay.target.isConnected
        ? replay.target
        : win.document.querySelector(selector);
    target?.dispatchEvent(new event.constructor(event.type, event));
}

function createBridge(win)
{
    const gate = CreateGate();
    const view = {
        badgeText: '',
        badge: null,
        commands: FIRST_COMMAND,
        stepped: false,
    };
    const post = (kind, payload) => win.parent.postMessage(
        envelope(kind, payload),
        win.location.origin,
    );
    const postState = () => post(toStudio.state, gate.Snapshot());

    function showBadge(visible)
    {
        view.badge?.remove();
        view.badge = null;
        if (visible)
        {
            view.badge = buildBadge(win, view.badgeText);
            win.document.body.append(view.badge);
        }
    }

    function describe(intent)
    {
        return {
            seq: view.commands,
            intent: SafeData(intent),
            housekeeping: ungated.has(intent.type),
        };
    }

    const observer = {
        Before(combat, intent)
        {
            const verdict = gate.Decide(intent);
            view.stepped = verdict === Verdict.stepped;
            if (verdict !== Verdict.hold)
            {
                view.commands += 1;
                return undefined;
            }
            gate.Hold({
                intent,
                replay: replayOf(win),
            });
            post(toStudio.held, { intent: SafeData(intent) });
            postState();
            return new Error(protocol.gate.heldMessage);
        },

        After(combat, intent, result)
        {
            const events = (result?.events ?? []).slice(FIRST_COMMAND, limits.maxEvents);
            post(toStudio.command, {
                ...describe(intent),
                stepped: view.stepped,
                eventCount: events.length,
            });
            if (events.length > NO_EVENTS)
            {
                post(toStudio.events, {
                    seq: view.commands,
                    events: SafeData(events),
                });
            }
        },

        Failed(combat, intent, error)
        {
            post(toStudio.command, {
                ...describe(intent),
                stepped: view.stepped,
                error: error.message,
            });
        },
    };

    const handlers = {
        [toGame.hello]: (payload) =>
        {
            view.badgeText = payload?.badgeText ?? '';
            postState();
        },
        [toGame.pause]: () =>
        {
            gate.Pause();
            showBadge(true);
            postState();
        },
        [toGame.run]: () =>
        {
            gate.Run();
            showBadge(false);
            postState();
        },
        [toGame.step]: () =>
        {
            const released = gate.Step();
            postState();
            if (released?.replay)
            {
                startAgain(win, released.replay);
            }
        },
    };

    win.addEventListener(MESSAGE_EVENT, (event) =>
    {
        if (isForUs(win, event))
        {
            handlers[event.data.kind]?.(event.data.payload);
        }
    });
    win.addEventListener(KEY_EVENT, (event) =>
    {
        if (protocol.keys.forward.includes(event.key))
        {
            event.preventDefault();
            post(toStudio.key, keyPayload(event));
        }
    }, CAPTURE);
    SetDispatchObserver(observer);
    post(toStudio.ready, { mode: modes.running });
    return gate;
}

/** Installs the bridge when this load is inside Studio's Playtest; returns the gate, or null. */
export function InstallStudioDebugBridge(win = globalThis)
{
    return hasSameOriginParent(win)
        ? createBridge(win)
        : null;
}
