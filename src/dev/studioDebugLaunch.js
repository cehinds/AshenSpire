// Tells Studio's Playtest why a quick fight could not open, instead of the game's crash screen.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

/** Posts the refusal to the page that hosts this game; does nothing outside Studio's frame. */
export function ReportLaunchRefused(win, reason)
{
    const host = win.parent;
    if (!host || host === win)
    {
        return false;
    }
    host.postMessage(
        {
            channel: protocol.channel,
            version: protocol.version,
            kind: protocol.launch.toStudio.refused,
            payload: { reason },
        },
        win.location.origin,
    );
    return true;
}
