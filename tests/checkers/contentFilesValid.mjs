// tests/checkers/contentFilesValid.mjs — every content JSON parses, and notes configs note numbers.
// criteria names which configs get the parse check and which get the `$note` check.

import { posix } from 'node:path';
import { JoinKeyedPath } from '../../tools/score-studio/contentEditor/keyedPath.js';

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

// The settings folder the map names, with its closing slash; null when no map is given.
function settingsFolder(configs, criteria)
{
    const folder = configs[criteria.settingsMapConfig]?.[0]?.data?.folder;
    return folder
        ? `${folder}${posix.sep}`
        : null;
}

// A module settings file holds one table per key; each table is checked as its own file.
// Any other document is checked whole.
function splitSettings(entry, noteKey, folder)
{
    if (!isRecord(entry.data) || folder === null || !entry.path.startsWith(folder))
    {
        return [entry];
    }
    return Object.entries(entry.data)
        .filter(([key, value]) => key !== noteKey && isRecord(value))
        .map(([key, value]) => ({
            path: JoinKeyedPath(entry.path, key),
            data: value,
        }));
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
        .flatMap(entry => splitSettings(entry, criteria.noteKey, settingsFolder(configs, criteria)))
        .flatMap(entry => noteResults(entry, criteria.noteKey));
    return [
        ...parsed,
        ...noted,
    ];
}
