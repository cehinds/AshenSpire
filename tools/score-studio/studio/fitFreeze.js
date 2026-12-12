// Whether the card faces hold their fitted text size while a hand gesture runs. A box drag only
// moves the layer; the text is fitted again once, when the gesture ends and the freeze lifts.
let frozen = false;
const thawHandlers = new Set();
const pending = new Set();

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
        const waiting = [...pending];
        pending.clear();
        waiting.forEach((callback) => callback());
        thawHandlers.forEach((handler) => handler());
    }
}

/** Calls the handler each time the fit thaws; returns a function that stops it. */
export function OnFitThaw(handler)
{
    thawHandlers.add(handler);
    return () => thawHandlers.delete(handler);
}

/** Runs the callback now, or once when the fit thaws; the same callback queues only once. */
export function WhenThawed(callback)
{
    if (!frozen)
    {
        callback();
        return;
    }
    pending.add(callback);
}
