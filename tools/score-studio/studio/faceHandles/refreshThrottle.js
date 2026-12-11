// Runs a refresh at most once per window while a drag keeps asking for it, with a trailing run so
// the last change always shows. The clock and the timer are passed in so tests can drive them.
export function ThrottledRefresh(run, windowMs, clock = Date.now, timer = setTimeout)
{
    const lastRun = new Map();
    const waiting = new Set();
    const fire = (key) =>
    {
        waiting.delete(key);
        lastRun.set(key, clock());
        run(key);
    };
    return (key) =>
    {
        if (!key || waiting.has(key))
        {
            return;
        }
        const since = clock() - (lastRun.get(key) ?? -windowMs);
        waiting.add(key);
        timer(() => fire(key), Math.max(0, windowMs - since));
    };
}
