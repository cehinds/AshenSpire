// Buttons a section lists in its config (`actions`) that run a handler the host registered.
// The editor names no handler itself, so a host adds its own without a code change here.

const handlers = new Map();
const NO_ACTIONS = [];

/** Registers `handler(context)` under `name`; a section's action names it as `handler`. */
export function RegisterSectionAction(name, handler)
{
    handlers.set(name, handler);
}

function runAction(action, context)
{
    const handler = handlers.get(action.handler);
    if (!handler)
    {
        return;
    }
    Promise.resolve(handler(context)).catch((error) =>
    {
        context.setStatus?.(error.message, true);
    });
}

/** One ⋮ menu row per configured action; `context` is what its handler receives. */
export function SectionActionRows(actions, context)
{
    return (actions || NO_ACTIONS).map((action) => ({
        label: action.label,
        tip: action.title,
        run: () => runAction(action, context),
    }));
}
