// Option lines grouped by one column of their items (`groupBy`); each group is headed by the row
// of `groupSource` whose key is the group's value. Groups keep the order they first appear in.
const NO_GROUP = '';

function headingRow(name, rows)
{
    const found = rows.find((entry) => entry.value === name);
    return found || {
        value: name,
        item: null,
    };
}

/** [{ heading, items }]: one group of every item, with no heading, when `groupBy` is unset. */
export function OptionGroups(items, field, groupRows)
{
    if (!field.groupBy)
    {
        return [
            {
                heading: null,
                items,
            },
        ];
    }
    const groups = new Map();
    for (const entry of items)
    {
        const name = entry.item?.[field.groupBy] ?? NO_GROUP;
        if (!groups.has(name))
        {
            groups.set(name, []);
        }
        groups.get(name).push(entry);
    }
    return [...groups].map(([name, members]) => ({
        heading: headingRow(name, groupRows),
        items: members,
    }));
}
