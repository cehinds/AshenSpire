// Keep observations on the isolated transaction. Nothing enters cards, event logs or digests.
import config from './debug.json' with { type: 'json' };

function indexBranch(
    node,
    path,
    lookup,
)
{
    if (!node || typeof node !== typeof {})
    {
        return;
    }
    if (node.on || node.p || node.op || node.script)
    {
        // If two branches share a reference, avoid incorrectly attributing a call to either.
        const key = path.join(config.path);
        lookup.set(
            node,
            lookup.has(node)
                ? null
                : key,
        );
    }
    for (const [field, child] of Object.entries(node))
    {
        indexBranch(
            child,
            [...path, field],
            lookup,
        );
    }
}

/**
 * Index the engine's own rule objects by their position in the graph.
 * @param {object[]} triggers Ordered triggers resolved for this card.
 * @returns {WeakMap} Identity keys, never operation names or comparisons by value.
 */
export function NodePaths(triggers)
{
    const lookup = new WeakMap();
    triggers.forEach((trigger, index) =>
        indexBranch(
            trigger,
            [index],
            lookup,
        )
    );
    return lookup;
}

function record(
    nodes,
    node,
    key,
)
{
    const row = {
        key,
        label: node.on ?? node.p ?? node.op ?? node.script,
        calls: 0,
        elapsed: 0,
        deltas: {},
    };
    nodes.push(row);
    return row;
}

function observe(
    row,
    run,
    snapshot,
)
{
    const before = snapshot();
    const start = performance.now();
    const result = run();
    row.elapsed += performance.now() - start;
    row.calls++;
    if (typeof result === typeof true)
    {
        row.last = result;
        row.passed = (row.passed ?? 0) + Number(result);
    }
    const after = snapshot();
    for (const [key, value] of Object.entries(before))
    {
        const delta = after[key] - value;
        if (delta)
        {
            row.deltas[key] = (row.deltas[key] ?? 0) + delta;
        }
    }
    return result;
}

/**
 * Wrap just the original node calls, including nested predicates and repeated actions.
 * @param {object} frame Current transaction sources, combat snapshot callback and result list.
 * @returns {Function} Observer returning the unchanged engine result.
 */
export function NodeObserver({
    triggers,
    snapshot,
    nodes,
})
{
    const index = NodePaths(triggers);
    const readings = new WeakMap();
    return (node, run) =>
    {
        const key = index.get(node);
        if (!key)
        {
            return run();
        }
        if (!readings.has(node))
        {
            readings.set(
                node,
                record(
                    nodes,
                    node,
                    key,
                ),
            );
        }
        return observe(
            readings.get(node),
            run,
            snapshot,
        );
    };
}
