// A bounded concurrency queue in the p-limit pattern: calls run at most `concurrency` at a time,
// the rest wait in order.
import limits from './limitConcurrency.json' with { type: 'json' };

export function LimitConcurrency(concurrency = limits.concurrency)
{
    const waiting = [];
    let active = 0;
    const next = () =>
    {
        active -= 1;
        waiting.shift()?.();
    };
    const run = async (task) =>
    {
        active += 1;
        try
        {
            return await task();
        }
        finally
        {
            next();
        }
    };
    return (task) =>
    {
        if (active < concurrency)
        {
            return run(task);
        }
        return new Promise((resolve, reject) =>
        {
            waiting.push(() => run(task).then(resolve, reject));
        });
    };
}
