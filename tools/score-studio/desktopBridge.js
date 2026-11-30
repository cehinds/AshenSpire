// The one place Score Studio touches window.scoreStudioDesktop, so tests can pass a fake.
const BRIDGE_GLOBAL = 'scoreStudioDesktop';
const BRIDGE_CALLS = Object.freeze(
    [
        'getInfo',
        'checkForUpdate',
        'applyUpdate',
        'installUpdate',
        'restartStudio',
        'downloadInstaller',
        'runInstaller',
        'reportMenuState',
        'reportWindowTitle',
        'setChannel',
        'chooseRepoFolder',
        'setMode',
        'copyEditsToRepo',
        'openFolder',
    ],
);
// Calls that subscribe to an app event and return the function that unsubscribes.
const BRIDGE_SUBSCRIPTIONS = Object.freeze(
    [
        'onMenuCommand',
        'onUpdateProgress',
    ],
);

/** The desktop app's bridge object, or null in the browser version. */
export function FindDesktopBridge(scope = globalThis)
{
    return scope[BRIDGE_GLOBAL] ?? null;
}

/** True when this app shell sends native menu commands (older shells do not). */
export function SupportsNativeMenu(bridge)
{
    return typeof bridge?.onMenuCommand === 'function';
}

function createCall(bridge, name)
{
    const call = async (...args) => bridge[name](...args);
    return [name, call];
}

function createSubscription(bridge, name)
{
    const subscribe = (callback) =>
    {
        const unsubscribe = bridge[name]?.(callback);
        return typeof unsubscribe === 'function'
            ? unsubscribe
            : () => undefined;
    };
    return [name, subscribe];
}

/** The bridge calls as promise-returning functions; a throw becomes a rejection. */
export function CreateDesktopAdapter(bridge)
{
    const calls = BRIDGE_CALLS.map((name) => createCall(bridge, name));
    const subscriptions = BRIDGE_SUBSCRIPTIONS.map((name) => createSubscription(bridge, name));
    return Object.freeze(Object.fromEntries([...calls, ...subscriptions]));
}
