// One generic observer around combat commands, for debug tools. Nothing installs it in a normal
// load, and it never changes what a command does: it can only watch or refuse before it starts.
let installedObserver = null;

/** Installs `observer` ({ Before, After, Failed }), or removes it when given nothing. */
export function SetDispatchObserver(observer)
{
    installedObserver = observer || null;
}

/** True while an observer is installed. */
export function HasDispatchObserver()
{
    return installedObserver !== null;
}

function tell(callName, ...args)
{
    try
    {
        return installedObserver[callName]?.(...args);
    }
    catch
    {
        // A faulty observer must never break the fight it watches.
        return undefined;
    }
}

/**
 * Runs one command through `run`. Before may return an Error to refuse the command untouched;
 * After and Failed see the result or the error. A transaction's inner call is not observed twice.
 */
export function ObserveDispatch(combat, intent, run)
{
    if (!installedObserver || combat._foundationTransaction)
    {
        return run(combat, intent);
    }
    const refusal = tell('Before', combat, intent);
    if (refusal instanceof Error)
    {
        throw refusal;
    }
    let result;
    try
    {
        result = run(combat, intent);
    }
    catch (error)
    {
        tell('Failed', combat, intent, error);
        throw error;
    }
    tell('After', combat, intent, result);
    return result;
}

const screens = new WeakMap();
let latestCombat = null;

/**
 * The screen showing `combat` says how to run a command it did not start itself: Mounted, Ready,
 * Prepare(intent) before, Settle(events) after, Abort() when the engine refused.
 */
export function RegisterCombatScreen(combat, screen)
{
    screens.set(combat, screen);
    latestCombat = combat;
}

/** The fight whose screen mounted last and has not closed, or null. */
export function MountedCombat()
{
    return latestCombat;
}

/** The screen showing `combat`, or null once it is gone. Tells the observer when one goes. */
export function CombatScreenOf(combat)
{
    return screens.get(combat) ?? null;
}

/** The screen showing `combat` has closed: its held commands can no longer be played. */
export function UnregisterCombatScreen(combat)
{
    screens.delete(combat);
    if (latestCombat === combat)
    {
        latestCombat = null;
    }
    if (installedObserver)
    {
        tell('ScreenGone', combat);
    }
}
