// Two DOM helpers the dock workspace shares: making an element with classes, and putting a list
// of elements under a parent in order while moving only the ones that are out of place.

/** An element of `tag` with the given class names. */
export function CreateElement(tag, ...classNames)
{
    const element = document.createElement(tag);
    element.className = classNames.filter(Boolean).join(' ');
    return element;
}

/** Puts `desired` under `parent` in order; a node already in place is never moved. */
export function ReconcileChildren(parent, desired)
{
    let cursor = parent.firstChild;
    for (const element of desired)
    {
        if (element === cursor)
        {
            cursor = cursor.nextSibling;
            continue;
        }
        parent.insertBefore(element, cursor);
    }
    while (cursor)
    {
        const following = cursor.nextSibling;
        cursor.remove();
        cursor = following;
    }
}

/** An element's client rect as a plain { left, top, width, height } object. */
export function PlainRect(element)
{
    const box = element.getBoundingClientRect();
    return {
        left: box.left ?? box.x,
        top: box.top ?? box.y,
        width: box.width,
        height: box.height,
    };
}
