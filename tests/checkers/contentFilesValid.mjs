// tests/checkers/contentFilesValid.mjs — every content JSON parses, and every top-level number in
// a notes config has its own `$note` entry. criteria names which configs get which check.

const NAME_SEPARATOR = ' › ';
const PARSES_CHECK = 'parses';
const NOTE_CHECK = 'note';
const NUMBER_TYPE = 'number';

function itemName(...parts)
{
    return parts.join(NAME_SEPARATOR);
}

function parseResult(entry)
{
    return {
        name: itemName(PARSES_CHECK, entry.path),
        ok: !entry.error,
        detail: entry.error,
    };
}

function isRecord(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function noteResults(entry, noteKey)
{
    if (!isRecord(entry.data))
    {
        return [];
    }
    const notes = isRecord(entry.data[noteKey])
        ? entry.data[noteKey]
        : {};
    return Object.entries(entry.data)
        .filter(([, value]) => typeof value === NUMBER_TYPE)
        .map(([key]) => ({
            name: itemName(
                NOTE_CHECK,
                entry.path,
                key,
            ),
            ok: key in notes,
            detail: `${key} has no ${noteKey} entry`,
        }));
}

function namedEntries(configs, names)
{
    return (names ?? []).flatMap((name) =>
    {
        if (!configs[name])
        {
            throw new Error(`criteria names config ${name}, which the suite does not give`);
        }
        return configs[name];
    });
}

export function Check({ configs, criteria })
{
    const parsed = namedEntries(configs, criteria.parseConfigs).map(parseResult);
    const noted = namedEntries(configs, criteria.noteConfigs)
        .flatMap(entry => noteResults(entry, criteria.noteKey));
    return [
        ...parsed,
        ...noted,
    ];
}
