// Whether the card faces hold their fitted text size while a hand gesture runs. A box drag only
// moves the layer; the text is fitted again once, when the gesture ends and the freeze lifts.
let frozen = false;
const thawHandlers = new Set();

/** True while faces should not be redrawn and refitted. */
export function IsFitFrozen()
{
    return frozen;
}

/** Freezes or thaws the fit; thawing runs every handler once. */
export function SetFitFrozen(flag)
{
    const wasFrozen = frozen;
    frozen = Boolean(flag);
    if (wasFrozen && !frozen)
    {
        thawHandlers.forEach((handler) => handler());
    }
}

/** Calls the handler each time the fit thaws; returns a function that stops it. */
export function OnFitThaw(handler)
{
    thawHandlers.add(handler);
    return () => thawHandlers.delete(handler);
}
