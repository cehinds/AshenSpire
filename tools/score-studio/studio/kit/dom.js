// The Studio's one DOM toolkit: element lookups, listeners and the event and key names, so no
// module keeps its own copy. Lookups that must find their element throw a clear error.
const MISSING_ELEMENT_PREFIX = 'Score Studio element is missing: #';

/** Event names, defined once for every Studio module. */
export const DomEvent = Object.freeze({
    Blur: 'blur',
    Change: 'change',
    Click: 'click',
    Close: 'close',
    ContextMenu: 'contextmenu',
    DoubleClick: 'dblclick',
    DragEnd: 'dragend',
    DragLeave: 'dragleave',
    DragOver: 'dragover',
    DragStart: 'dragstart',
    Drop: 'drop',
    Focus: 'focus',
    FocusIn: 'focusin',
    Input: 'input',
    KeyDown: 'keydown',
    PageHide: 'pagehide',
    Toggle: 'toggle',
    VisibilityChange: 'visibilitychange',
});

/** KeyboardEvent.key values the Studio reacts to. */
export const KeyName = Object.freeze({
    ArrowDown: 'ArrowDown',
    ArrowLeft: 'ArrowLeft',
    ArrowRight: 'ArrowRight',
    ArrowUp: 'ArrowUp',
    End: 'End',
    Enter: 'Enter',
    Escape: 'Escape',
    Home: 'Home',
    Space: ' ',
    Tab: 'Tab',
});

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
