// The one place Score Studio touches window.scoreStudioDesktop, so tests can pass a fake.
const BRIDGE_GLOBAL = 'scoreStudioDesktop';
const BRIDGE_CALLS = Object.freeze(
    [
        'getInfo',
        'checkForUpdate',
        'applyUpdate',
        'setChannel',
        'chooseRepoFolder',
        'setMode',
        'copyEditsToRepo',
        'openFolder',
    ],
);

/** The desktop app's bridge object, or null in the browser version. */
export function FindDesktopBridge(scope = globalThis)
{
    return scope[BRIDGE_GLOBAL] ?? null;
}

/** The bridge calls as promise-returning functions; a throw becomes a rejection. */
export function CreateDesktopAdapter(bridge)
{
    const entries = BRIDGE_CALLS.map((name) =>
    {
        const call = async (...args) => bridge[name](...args);
        return [name, call];
    });
    return Object.freeze(Object.fromEntries(entries));
}
