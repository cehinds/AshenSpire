// Turns a row of a game's own data file into a record of a kind, by the kind file's map: each
// field names where its value comes from. Pure; a map holds no game words of its own.
const PATH_SEPARATOR = '.';
const NO_TEXT = '';
const LIST_SEPARATOR = ', ';

function pathValue(row, path)
{
    return path.split(PATH_SEPARATOR).reduce(
        (value, step) => value?.[step],
        row,
    );
}

function tagsOf(row)
{
    return row.tags ?? [];
}

function tagValue(row, prefix)
{
    const tag = tagsOf(row).find(entry => entry.startsWith(prefix));
    return tag
        ? tag.slice(prefix.length)
        : NO_TEXT;
}

function tagFlag(row, rule)
{
    const present = tagsOf(row).includes(rule.tagFlag);
    if (!('yes' in rule))
    {
        return present;
    }
    return present
        ? rule.yes
        : rule.no;
}

function joined(row, rule)
{
    const parts = rule.join.map(path => pathValue(row, path));
    return parts.some(part => part === undefined)
        ? undefined
        : parts.join(rule.separator);
}

function listOf(row, rule)
{
    const items = pathValue(row, rule.list) ?? [];
    return items
        .map(item => item[rule.item])
        .join(rule.separator ?? LIST_SEPARATOR);
}

function firstOf(row, rule)
{
    for (const candidate of rule.firstOf)
    {
        const value = valueOf(row, candidate);
        if (value !== undefined && value !== NO_TEXT)
        {
            return value;
        }
    }
    return undefined;
}

function plainValue(row, rule)
{
    const value = pathValue(row, rule.from);
    return rule.replace
        ? String(value).replaceAll(rule.replace[0], rule.replace[1])
        : value;
}

function valueOf(row, rule)
{
    if ('from' in rule)
    {
        return plainValue(row, rule);
    }
    if ('tagFlag' in rule)
    {
        return tagFlag(row, rule);
    }
    if ('tagValue' in rule)
    {
        return tagValue(row, rule.tagValue);
    }
    if ('count' in rule)
    {
        return (pathValue(row, rule.count) ?? []).length;
    }
    if ('join' in rule)
    {
        return joined(row, rule);
    }
    if ('list' in rule)
    {
        return listOf(row, rule);
    }
    return firstOf(row, rule);
}

/** One record from a data row: each field of the map takes the value its rule reads from the row. */
export function MapRow(row, map)
{
    return Object.fromEntries(
        Object.entries(map).map(([field, rule]) => [field, valueOf(row, rule)]),
    );
}

/** The records of a list of data rows. */
export function MapRows(rows, map)
{
    return rows.map(row => MapRow(row, map));
}
