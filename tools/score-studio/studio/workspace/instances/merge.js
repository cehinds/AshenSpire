import config from './instance.json' with { type: 'json' };

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const object = value => value && typeof value === typeof {} && !Array.isArray(value);

function mapBy(list, key)
{
    if (!list.every(row => row?.[key] != null))
    {
        return null;
    }
    const map = new Map(list.map(row => [row[key], row]));
    return map.size === list.length
        ? map
        : null;
}

function collection(input, key)
{
    const { conflicts, path } = input;
    const base = mapBy(input.before, key);
    const draft = mapBy(input.local, key);
    const current = mapBy(input.live, key);
    if (!base || !draft || !current)
    {
        conflicts.add(path);
        return input.live;
    }
    const order = merge({
        before: [...base.keys()],
        local: [...draft.keys()],
        live: [...current.keys()],
        conflicts,
        path,
    });
    const combined = new Map();
    const ids = new Set([
        ...base.keys(),
        ...draft.keys(),
        ...current.keys(),
    ]);
    for (const id of ids)
    {
        combined.set(
            id,
            merge({
                before: base.get(id),
                local: draft.get(id),
                live: current.get(id),
                conflicts,
                path: [path, id].join(config.separator),
            }),
        );
    }
    return order.map(id => combined.get(id));
}

function fields({
    before,
    local,
    live,
    conflicts,
    path,
})
{
    const entries = [];
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(local),
        ...Object.keys(live),
    ]);
    for (const key of keys)
    {
        const value = merge({
            before: before[key],
            local: local[key],
            live: live[key],
            conflicts,
            path: [path, key].filter(Boolean).join(config.separator),
        });
        if (value !== undefined)
        {
            entries.push([key, value]);
        }
    }
    return Object.fromEntries(entries);
}

function merge(input)
{
    const {
        before,
        local,
        live,
        path,
        conflicts,
    } = input;
    if (same(before, local) || same(live, local))
    {
        return live;
    }
    if (same(before, live))
    {
        return local;
    }
    const values = [
        before,
        local,
        live,
    ];
    if (values.every(object))
    {
        return fields(input);
    }
    if (Object.hasOwn(config.collections, path) && values.every(Array.isArray))
    {
        return collection(input, config.collections[path]);
    }
    conflicts.add(path);
    return live;
}

/**
 * Reconcile a private panel with current Studio values without changing either snapshot.
 * @param {object} before Snapshot at launch.
 * @param {object} local Private edits.
 * @param {object} live Current project.
 * @returns {object} Merged fields or a list of conflicting property paths.
 */
export function PlanPanelChanges(
    before,
    local,
    live,
)
{
    const conflicts = new Set();
    const proposed = fields({
        before,
        local,
        live,
        conflicts,
        path: '',
    });
    const keys = new Set([...Object.keys(proposed), ...Object.keys(live)]);
    const changed = [...keys].filter(key => !same(proposed[key], live[key]));
    return {
        proposed: conflicts.size
            ? null
            : proposed,
        conflicts: [...conflicts],
        changed,
    };
}
