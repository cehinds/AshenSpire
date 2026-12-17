// One draw for many requests: Request() schedules a draw, Run() draws now and satisfies any
// pending request, and a request made during a draw is ignored so a render cannot loop.

/** A coalesced renderer around `draw`; `schedule` runs a task later (a microtask by default). */
export function CreateCoalescedRender(draw, schedule = queueMicrotask)
{
    let pending = false;
    let drawing = false;

    function run()
    {
        pending = false;
        drawing = true;
        try
        {
            draw();
        }
        finally
        {
            drawing = false;
        }
    }

    return {
        Request()
        {
            if (pending || drawing)
            {
                return;
            }
            pending = true;
            schedule(() =>
            {
                if (pending)
                {
                    run();
                }
            });
        },
        Run: run,
    };
}

/**
 * Coalesce resize notifications and write layout outside the observer delivery cycle.
 * @param element The mounted element whose dimensions drive the layout.
 * @param fit Resize work to do once in the next animation frame.
 * @param environment Window that owns the observer and frame scheduler.
 * @returns A function that cancels observation and any pending work.
 */
export function ObserveLayout(element, fit, environment = globalThis)
{
    if (!environment.ResizeObserver)
    {
        return () => {};
    }
    let active = true;
    const render = CreateCoalescedRender(() =>
    {
        if (active && element.isConnected)
        {
            fit();
        }
    }, draw => environment.requestAnimationFrame(draw));
    const observer = new environment.ResizeObserver(render.Request);
    observer.observe(element);
    return () =>
    {
        active = false;
        observer.disconnect();
    };
}
