// Buttons a section lists in its config (`actions`) that run a handler the host registered.
// The editor names no handler itself, so a host adds its own without a code change here.
import { Button } from './dom.js';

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

/** One button per configured action; `context` is what its handler receives. */
export function SectionActionButtons(actions, className, context)
{
    return (actions || NO_ACTIONS).map((action) => Button(
        action.label,
        className,
        () => runAction(action, context),
        action.title,
    ));
}
