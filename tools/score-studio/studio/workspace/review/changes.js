import config from './review.json' with { type: 'json' };

const { words } = config;
const equals = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const record = value => Boolean(value) && typeof value === typeof {};
const keys = (before, after) => new Set([...Object.keys(before), ...Object.keys(after)]);

function compare(
    before,
    after,
    path,
    changes,
)
{
    if (equals(before, after))
    {
        return;
    }
    if (record(before) && record(after) && Array.isArray(before) === Array.isArray(after))
    {
        for (const key of keys(before, after))
        {
            if (!config.meta.includes(key))
            {
                compare(
                    before[key],
                    after[key],
                    [...path, key],
                    changes,
                );
            }
        }
        return;
    }
    changes.push({
        path,
        before,
        after,
    });
}

function indexBy(list, field)
{
    if (!Array.isArray(list) || list.some(row => row?.[field] == null))
    {
        return null;
    }
    const map = new Map(list.map(row => [row[field], row]));
    return map.size === list.length
        ? map
        : null;
}

function addRecord(
    groups,
    key,
    id,
    original,
    current,
)
{
    const changes = [];
    compare(
        original,
        current,
        [],
        changes,
    );
    if (!changes.length)
    {
        return;
    }
    const label = current?.name || original?.name || id;
    const status = !current
        ? words.removed
        : !original
            ? words.new
            : label;
    groups.push({
        key,
        label,
        status,
        id,
        kind: config.collections[key].kind,
        changes,
        exists: !!current,
    });
}

function collection(
    groups,
    key,
    before,
    after,
)
{
    const spec = config.collections[key];
    const left = indexBy(before, spec.key);
    const right = indexBy(after, spec.key);
    if (!left || !right)
    {
        return false;
    }
    for (const id of new Set([...left.keys(), ...right.keys()]))
    {
        addRecord(
            groups,
            key,
            id,
            left.get(id),
            right.get(id),
        );
    }
    const shared = [...left.keys()].filter(id => right.has(id));
    const reordered = [...right.keys()].filter(id => left.has(id));
    if (!equals(shared, reordered))
    {
        groups.push({
            key,
            label: words.order,
            changes: [{
                path: [],
                before: shared,
                after: reordered,
            }],
        });
    }
    return true;
}

/**
 * Compare named records by identity so adding one row never looks like renaming every row.
 * @param {object} before Checkpoint values.
 * @param {object} after Current project values.
 * @returns {object[]} Changed records and field paths.
 */
export function ReviewGroups(before, after)
{
    const groups = [];
    for (const key of keys(before, after))
    {
        if (config.ignore.includes(key) || equals(before[key], after[key]))
        {
            continue;
        }
        if (
            Object.hasOwn(config.collections, key)
            && collection(
                groups,
                key,
                before[key],
                after[key],
            )
        )
        {
            continue;
        }
        const changes = [];
        compare(
            before[key],
            after[key],
            [],
            changes,
        );
        if (changes.length)
        {
            groups.push({ key, changes });
        }
    }
    return groups;
}
