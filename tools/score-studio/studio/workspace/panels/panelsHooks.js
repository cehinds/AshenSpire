// The renderer's extension points: drag, floats, splitters and sections register here, and the
// renderer runs them after it draws, so no panels module imports another's internals.
import hooksConfig from '../config/panelsHooks.json' with { type: 'json' };

const handlers = new Map(Object.values(hooksConfig.names).map((name) => [name, []]));

function handlersOf(name)
{
    const list = handlers.get(name);
    if (!list)
    {
        throw new Error(`${hooksConfig.unknownHookError}: ${name}`);
    }
    return list;
}

/** Adds a handler to a named hook; returns a function that removes it. */
export function OnPanelsHook(name, handler)
{
    const list = handlersOf(name);
    list.push(handler);
    return () =>
    {
        const at = list.indexOf(handler);
        if (at >= 0)
        {
            list.splice(at, 1);
        }
    };
}

/** Runs every handler of a named hook with the renderer's arguments, in registration order. */
export function RunPanelsHook(name, ...args)
{
    for (const handler of handlersOf(name))
    {
        handler(...args);
    }
}

/** The hook names, from config: what the renderer calls and when. */
export const PanelsHooks = Object.freeze({ ...hooksConfig.names });
