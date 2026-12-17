// A folder filter keeps the files of a folder that a section or panel is about: `field` names a
// value of the file (dotted), and the file stays when that value equals `equals`, or is a list
// holding `includes`. Pure; the filters are data in contentEditor.json.
const PATH_SEPARATOR = '.';

function valueAt(value, field)
{
    return field.split(PATH_SEPARATOR).reduce(
        (found, step) => found?.[step],
        value,
    );
}

/** True when the file value passes the filter; no filter keeps everything. */
export function MatchesFilter(value, filter)
{
    if (!filter)
    {
        return true;
    }
    const found = valueAt(value, filter.field);
    if ('present' in filter)
    {
        return (found !== undefined && found !== null) === filter.present;
    }
    if ('includes' in filter)
    {
        return Array.isArray(found) && found.includes(filter.includes);
    }
    return found === filter.equals;
}
