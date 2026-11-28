// Generic before/after compare of scored rows: content edits and feature changes both feed it
// groups of { id, label, metrics, boundary, rows: { key: { name, values } } }.

function shownMetrics(group)
{
    return [
        ...new Set([
            ...group.metrics,
            group.boundary,
        ]),
    ].filter(Boolean);
}

function sameValues(before, after, metrics)
{
    return metrics.every((metric) => before.values[metric] === after.values[metric]);
}

function firstNumberChange(row, metric)
{
    const before = row.before?.[metric];
    const after = row.after?.[metric];
    if (typeof before !== 'number' || typeof after !== 'number')
    {
        return Number.POSITIVE_INFINITY;
    }
    return Math.abs(after - before);
}

function changedRow(key, before, after)
{
    const named = after || before;
    return {
        key,
        name: named.name,
        before: before
            ? before.values
            : null,
        after: after
            ? after.values
            : null,
    };
}

function changedRows(beforeRows, afterRows, metrics)
{
    const keys = new Set([
        ...Object.keys(beforeRows),
        ...Object.keys(afterRows),
    ]);
    const changed = [];
    for (const key of keys)
    {
        const before = beforeRows[key];
        const after = afterRows[key];
        if (before && after && sameValues(before, after, metrics))
        {
            continue;
        }
        changed.push(changedRow(key, before, after));
    }
    const sortMetric = metrics[0];
    return changed.sort((left, right) =>
    {
        return firstNumberChange(right, sortMetric) - firstNumberChange(left, sortMetric);
    });
}

function crossingsOf(group, changed)
{
    const metric = group.boundary;
    if (!metric)
    {
        return [];
    }
    const crossed = changed.filter((row) =>
    {
        return row.before && row.after && row.before[metric] !== row.after[metric];
    });
    return crossed.map((row) =>
    {
        return {
            groupId: group.id,
            group: group.label,
            key: row.key,
            name: row.name,
            metric,
            from: row.before[metric],
            to: row.after[metric],
        };
    });
}

function compareGroup(beforeGroup, afterGroup)
{
    const group = afterGroup || beforeGroup;
    const changed = changedRows(
        beforeGroup?.rows || {},
        afterGroup?.rows || {},
        shownMetrics(group),
    );
    return {
        group: {
            id: group.id,
            label: group.label,
            metrics: group.metrics,
            boundary: group.boundary,
            changed,
        },
        crossings: crossingsOf(group, changed),
    };
}

// { groups, crossings, changedCount }: only rows whose shown numbers moved are kept.
export function CompareGroups(beforeGroups, afterGroups)
{
    const beforeById = new Map(beforeGroups.map((group) => [group.id, group]));
    const compared = afterGroups.map((group) => compareGroup(beforeById.get(group.id), group));
    const groups = compared.map((entry) => entry.group).filter((group) => group.changed.length);
    return {
        groups,
        crossings: compared.flatMap((entry) => entry.crossings),
        changedCount: groups.reduce((total, group) => total + group.changed.length, 0),
    };
}
