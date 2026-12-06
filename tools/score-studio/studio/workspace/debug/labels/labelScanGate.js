// Scans cost a full pass over the frame after every change, so they run only while something
// uses the labels. The gate starts the watcher when the first user appears and stops it when
// the last one is gone; Sync is safe to call as often as the answer might have changed.

/** A gate: wanted() says if any user is on; start() and stop() run once per change of that. */
export function CreateScanGate({ wanted, start, stop })
{
    let running = false;
    return {
        Running: () => running,
        Sync()
        {
            const now = Boolean(wanted());
            if (now === running)
            {
                return;
            }
            running = now;
            if (now)
            {
                start();
                return;
            }
            stop();
        },
    };
}
