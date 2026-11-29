// Loads an acceptance spec, replacing each {"$include": "<path>"} with that JSON file.
// An included list spreads into the list that names it, so specs can share checks and actions.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const INCLUDE_KEY = '$include';
const REQUEST_KEY = 'request';
const SENTENCE_JOINER = ' ';

function isInclude(value)
{
    const isObject = value !== null && typeof value === 'object' && !Array.isArray(value);
    return isObject && typeof value[INCLUDE_KEY] === 'string';
}

function readJson(path)
{
    return JSON.parse(readFileSync(path, 'utf8'));
}

function resolveListItem(item, baseDirectory)
{
    const resolved = resolveValue(item, baseDirectory);
    return isInclude(item) && Array.isArray(resolved)
        ? resolved
        : [resolved];
}

function resolveEntries(value, baseDirectory)
{
    const entries = Object.entries(value).map(([key, member]) => [
        key,
        resolveValue(member, baseDirectory),
    ]);
    return Object.fromEntries(entries);
}

// A path is relative to the file that names it.
function resolveValue(value, baseDirectory)
{
    if (isInclude(value))
    {
        const path = resolve(baseDirectory, value[INCLUDE_KEY]);
        return resolveValue(readJson(path), dirname(path));
    }
    if (Array.isArray(value))
    {
        return value.flatMap((item) => resolveListItem(item, baseDirectory));
    }
    if (value !== null && typeof value === 'object')
    {
        return resolveEntries(value, baseDirectory);
    }
    return value;
}

// A request may be a list of sentences; the report shows them as one paragraph.
export function LoadAcceptanceSpec(specPath)
{
    const path = resolve(specPath);
    const spec = resolveValue(readJson(path), dirname(path));
    if (Array.isArray(spec?.[REQUEST_KEY]))
    {
        spec[REQUEST_KEY] = spec[REQUEST_KEY].join(SENTENCE_JOINER);
    }
    return spec;
}
