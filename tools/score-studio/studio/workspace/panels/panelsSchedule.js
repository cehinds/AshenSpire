// Many store changes in a row draw the dock once: the renderer asks here for a paint and the
// paint runs after the current work, one time.
let renderer = null;
let pending = false;

function runPending()
{
    pending = false;
    renderer?.();
}

/** Sets the function that draws the dock. */
export function SetPanelsRenderer(next)
{
    renderer = next;
}

/** Asks for one paint after the current work; asking again before it runs changes nothing. */
export function RequestPanelsRender()
{
    if (pending)
    {
        return;
    }
    pending = true;
    queueMicrotask(runPending);
}

/** Draws now, and drops a paint that was waiting. */
export function RenderPanelsNow()
{
    pending = false;
    renderer?.();
}
