// Registers Studio's service worker and tells it to revalidate on the Gallery's Reload.
import config from './sw.json' with { type: 'json' };

export async function RegisterStudioWorker(target = globalThis)
{
    if (!target.navigator?.serviceWorker)
    {
        return null;
    }
    const url = new URL(config.script, import.meta.url);
    return target.navigator.serviceWorker.register(url, {
        scope: config.scope,
        type: config.moduleType,
    }).catch(() => null);
}

/** Asks the worker to refresh every cached file and forget the missing ones. */
export async function RevalidateStudioCache(target = globalThis)
{
    const ready = await target.navigator?.serviceWorker?.ready;
    ready?.active?.postMessage(config.revalidateMessage);
}
