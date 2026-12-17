// The Studio's one DOM toolkit: lookups, listeners and every tag, event, key, input-type and
// attribute name, so no module keeps its own copy. Required lookups throw a clear error.
import domTable from './dom.json' with { type: 'json' };
import componentTable from './components/components.json' with { type: 'json' };

const MISSING_ELEMENT_PREFIX = domTable.missingElementPrefix;

/** Event names, defined once for every Studio module. */
export const DomEvent = Object.freeze({ ...domTable.events });

/** Element tag names, defined once for every Studio module. */
export const DomTag = Object.freeze({ ...domTable.tags });

/** Input element types, from the component kit's one table. */
export const InputType = Object.freeze({ ...componentTable.inputTypes });

/** HTML attribute names, from the component kit's one table. */
export const DomAttr = Object.freeze({ ...componentTable.attrs });

/** KeyboardEvent.key values the Studio reacts to. */
export const KeyName = Object.freeze({ ...domTable.keys });

/** The element with this id; throws when the page has none. */
export function ById(id)
{
    const found = document.getElementById(id);
    if (!found)
    {
        throw new Error(MISSING_ELEMENT_PREFIX + id);
    }
    return found;
}

/** The element with this id, or null where a missing element is allowed. */
export function MaybeById(id)
{
    return document.getElementById(id);
}

/** The first element matching `selector` under `root`, or null. */
export function Query(selector, root = document)
{
    return root.querySelector(selector);
}

/** Every element matching `selector` under `root`, as an array. */
export function QueryAll(selector, root = document)
{
    return [...root.querySelectorAll(selector)];
}

/** Adds one listener and returns the function that removes it. */
export function On(
    target,
    eventName,
    handler,
    options,
)
{
    target.addEventListener(
        eventName,
        handler,
        options,
    );
    return () => target.removeEventListener(
        eventName,
        handler,
        options,
    );
}

/** One listener on `root` that calls `handler(event, match)` for events inside `selector`. */
export function Delegate(
    root,
    eventName,
    selector,
    handler,
)
{
    const listener = event =>
    {
        const match = event.target.closest?.(selector);
        if (!match || !root.contains(match))
        {
            return;
        }
        handler(event, match);
    };
    return On(
        root,
        eventName,
        listener,
    );
}

/** Replaces an element's markup. */
export function Fill(target, markup)
{
    target.innerHTML = markup;
}

/** Shows or hides an element through its hidden attribute. */
export function SetHidden(target, hidden)
{
    target.hidden = hidden;
}
