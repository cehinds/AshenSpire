// Registers Studio's service worker and tells it to revalidate on the Gallery's Reload.
import config from './sw.json' with { type: 'json' };
import { Toast } from './studio/toast.js';

// Shown once per page: a second update message while the toast is up adds nothing.
let announced = false;

function ShowUpdatedToast(event)
{
    if (announced || event.data?.type !== config.updatedMessage.type)
    {
        return;
    }
    announced = true;
    Toast(config.updatedToast.message, {
        actionLabel: config.updatedToast.action,
        onAction: () => globalThis.location.reload(),
        durationMs: config.updatedToast.durationMs,
    });
}

// An older build registered at the site root and so controlled the game too; it is removed.
async function RemoveOtherWorkers(container, origin)
{
    const studioScope = new URL(config.scope, origin).href;
    const found = await container.getRegistrations();
    const others = found.filter((registration) => registration.scope !== studioScope);
    await Promise.all(others.map((registration) => registration.unregister()));
}

export async function RegisterStudioWorker(target = globalThis)
{
    if (!target.navigator?.serviceWorker)
    {
        return null;
    }
    const scriptHref = String(new URL(config.script, import.meta.url));
    const container = target.navigator.serviceWorker;
    container.addEventListener(config.messageEvent, ShowUpdatedToast);
    await RemoveOtherWorkers(container, target.location.origin);
    const registration = await container.register(scriptHref, {
        scope: config.scope,
        type: config.moduleType,
    }).catch(() => null);
    container.controller?.postMessage(config.helloMessage);
    return registration;
}

/** Asks the worker to refresh every cached file and forget the missing ones. */
export async function RevalidateStudioCache(target = globalThis)
{
    const ready = await target.navigator?.serviceWorker?.ready;
    ready?.active?.postMessage(config.revalidateMessage);
}
