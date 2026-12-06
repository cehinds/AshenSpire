// The replay's give-up timer: one wait for the game's fight to show, then a wait that starts again
// with every command played, so a long replay is never cut off while it makes progress.
const NO_TIMER = null;

/**
 * A watchdog. `timers` is { set, clear } (the page's own by default); `onGiveUp` runs on
 * silence.
 */
export function CreateReplayWatchdog({
    startMs,
    progressMs,
    onGiveUp,
    timers = {
        set: (run, milliseconds) => setTimeout(run, milliseconds),
        clear: (timer) => clearTimeout(timer),
    },
})
{
    let timer = NO_TIMER;

    function arm(milliseconds, onSilence)
    {
        timers.clear(timer);
        timer = timers.set(onSilence, milliseconds);
    }

    return {
        /** Waits for the game's fight to show, and calls `onSilence` if it never does. */
        WaitForFight(onSilence)
        {
            arm(startMs, onSilence);
        },

        /** The replay is playing, or just played a command: the silence wait starts again. */
        Progress()
        {
            arm(progressMs, onGiveUp);
        },

        Stop()
        {
            timers.clear(timer);
            timer = NO_TIMER;
        },
    };
}
