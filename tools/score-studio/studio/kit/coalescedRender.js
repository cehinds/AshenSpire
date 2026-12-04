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
