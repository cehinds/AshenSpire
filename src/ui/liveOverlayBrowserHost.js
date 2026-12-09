// The browser side of the live Studio overlays: the session copy Studio left for a debug
// playtest, and the refresh event the stages redraw on. Importing it installs it.
import { InstallLiveOverlayHost } from '../model/liveOverlayHost.js';

const FUNCTION_TYPE = 'function';
const NO_SEARCH = '';

function debugSessionStorage(debugQueryFlag)
{
    const host = globalThis.window;
    const storage = host?.sessionStorage;
    if (!storage)
    {
        return null;
    }
    const search = String(host.location?.search || NO_SEARCH);
    return search.includes(debugQueryFlag)
        ? storage
        : null;
}

function readOverlay(storageKey, debugQueryFlag)
{
    try
    {
        const storage = debugSessionStorage(debugQueryFlag);
        const raw = storage?.getItem(storageKey);
        return raw
            ? JSON.parse(raw)
            : null;
    }
    catch
    {
        return null;
    }
}

function notifyRefresh(eventName)
{
    const host = globalThis.window;
    const canDispatch = typeof host?.dispatchEvent === FUNCTION_TYPE
        && typeof globalThis.CustomEvent === FUNCTION_TYPE;
    if (!canDispatch)
    {
        return;
    }
    host.dispatchEvent(new globalThis.CustomEvent(eventName));
}

export const LiveOverlayBrowserHost = Object.freeze({
    readOverlay,
    notifyRefresh,
});

InstallLiveOverlayHost(LiveOverlayBrowserHost);
