// Reloads Score Studio when a module fails to download; the browser cache keeps the ones that
// arrived, so the reload only fetches what failed. index.html loads this before studio.js.
import reloadConfig from './bootReload.json' with { type: 'json' };

const SCRIPT_TAG = 'SCRIPT';
const ERROR_EVENT = 'error';

function readReloadCount()
{
    try
    {
        return Number(sessionStorage.getItem(reloadConfig.storageKey)) || 0;
    }
    catch
    {
        return reloadConfig.maxReloads;
    }
}

function onScriptError(event)
{
    if (event.target?.tagName !== SCRIPT_TAG)
    {
        return;
    }
    ReloadAfterLoadFailure();
}

/** Whether `error` says a module did not download, as opposed to failing as it ran. */
export function IsModuleDownloadFailure(error)
{
    const message = String(error?.message ?? '');
    return reloadConfig.importFailureMessages.some((text) => message.includes(text));
}

/** Reloads the page while reloads remain; false once they are spent. */
export function ReloadAfterLoadFailure()
{
    const reloadCount = readReloadCount();
    if (reloadCount >= reloadConfig.maxReloads)
    {
        return false;
    }
    try
    {
        sessionStorage.setItem(reloadConfig.storageKey, String(reloadCount + 1));
    }
    catch
    {
        return false;
    }
    window.__studioReloading = true;
    location.reload();
    return true;
}

/** Forgets the reload count once the studio has booted. */
export function ClearBootReloads()
{
    try
    {
        sessionStorage.removeItem(reloadConfig.storageKey);
    }
    catch
    {
        // Storage can be blocked; there is then no count to clear.
    }
}

window.addEventListener(ERROR_EVENT, onScriptError, true);
