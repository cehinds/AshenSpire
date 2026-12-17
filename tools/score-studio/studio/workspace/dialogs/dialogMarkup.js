// Small helpers that change a dialog's classes and inline style and remember how to undo it, so
// a dialog that is reused (the static ones) comes back as the old Studio drew it.

const NOTE_PREFIX = '$';

/** Adds the class names that are missing; returns the ones it added. */
export function AddMissingClasses(element, classNames)
{
    const missing = classNames.filter((name) => !element.classList.contains(name));
    element.classList.add(...missing);
    return missing;
}

/** Adds and removes class names; returns what changed, for RestoreClasses. */
export function SwapClasses(element, add, remove)
{
    const present = remove.filter((name) => element.classList.contains(name));
    element.classList.remove(...present);
    return {
        added: AddMissingClasses(element, add),
        removed: present,
    };
}

/** Undoes SwapClasses. */
export function RestoreClasses(element, change)
{
    element.classList.remove(...change.added);
    element.classList.add(...change.removed);
}

/** Sets the inline style; returns what to put back. */
export function SetInlineStyle(element, style)
{
    const previous = {};
    Object.entries(style).forEach(([property, value]) =>
    {
        if (property.startsWith(NOTE_PREFIX))
        {
            return;
        }
        previous[property] = element.style[property];
        element.style[property] = value;
    });
    return previous;
}

/** Puts back what SetInlineStyle replaced. */
export function RestoreInlineStyle(element, previous)
{
    Object.entries(previous).forEach(([property, value]) =>
    {
        element.style[property] = value;
    });
}
