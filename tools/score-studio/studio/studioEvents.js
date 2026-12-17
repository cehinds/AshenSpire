// A small bus for what changed in Studio. Status items and the History pane subscribe to it
// instead of polling. No Studio imports, so any module may emit or listen.
import table from './studioEvents.json' with { type: 'json' };

export const StudioEventNames = Object.freeze({ ...table.names });

const listeners = new Map(Object.values(table.names).map((name) => [name, new Set()]));

function listenersOf(name)
{
    const found = listeners.get(name);
    if (!found)
    {
        throw new Error(`${table.unknown}${name}`);
    }
    return found;
}

/** Calls `listener` whenever the named event is emitted; returns the function that stops it. */
export function OnStudioEvent(name, listener)
{
    const found = listenersOf(name);
    found.add(listener);
    return () => found.delete(listener);
}

/** Tells every listener of the named event; one that throws does not stop the others. */
export function EmitStudioEvent(name)
{
    for (const listener of [...listenersOf(name)])
    {
        try
        {
            listener();
        }
        catch
        {
            // A broken listener must not stop an edit or the listeners after it.
        }
    }
}
