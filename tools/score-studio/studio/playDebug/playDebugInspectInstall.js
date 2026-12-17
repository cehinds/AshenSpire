// Starts Studio's half of inspect: it listens for the game's hover and menu messages, and turns
// the game's inspecting on or off for the Inspect button.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { RegisterPlayDebugHandlers, SendToGame } from './playDebugChannel.js';
import { InstallPlayCauses } from './playDebugCauses.js';
import { OpenInspectMenu } from './playDebugInspectMenu.js';
import { HideInspectHover, ShowInspectHover } from './playDebugOverlay.js';

const { toGame, toStudio } = protocol.inspectMessages;
const listeners = new Set();
let inspecting = false;

/** Listens for the game's inspect and cause messages. Safe to call once at start. */
export function InstallPlayInspect()
{
    RegisterPlayDebugHandlers({
        [toStudio.hover]: ShowInspectHover,
        [toStudio.menu]: OpenInspectMenu,
    });
    InstallPlayCauses();
}

/** True while the Inspect button is on. */
export function IsPlayInspecting()
{
    return inspecting;
}

/** Calls the listener when the Inspect button is turned on or off; returns the remover. */
export function SubscribePlayInspect(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Turns inspect on or off for the game; the outline goes away when it is turned off. */
export function SetPlayInspect(on)
{
    inspecting = on;
    SendToGame(toGame.inspect, { on });
    if (!on)
    {
        HideInspectHover();
    }
    listeners.forEach((listener) => listener(on));
}
