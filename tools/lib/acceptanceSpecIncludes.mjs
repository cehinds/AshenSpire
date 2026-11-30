// Loads an acceptance spec, replacing each {"$include": "<path>"} with that JSON file.
// An included list spreads into the list that names it, so specs can share checks and actions.
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PARENT_PREFIX = '..';
const CHAIN_JOINER = ' -> ';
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

// An include must stay inside the repository and must not name a file already being read.
function includedPath(include, baseDirectory, chain)
{
    const path = resolve(baseDirectory, include[INCLUDE_KEY]);
    const fromRoot = relative(ROOT, path);
    if (fromRoot.startsWith(PARENT_PREFIX) || isAbsolute(fromRoot))
    {
        throw new Error(`acceptance include outside the repository: ${path}`);
    }
    if (chain.includes(path))
    {
        const cycle = [
            ...chain,
            path,
        ].join(CHAIN_JOINER);
        throw new Error(`acceptance include cycle: ${cycle}`);
    }
    return path;
}

function resolveListItem(item, baseDirectory, chain)
{
    const resolved = resolveValue(item, baseDirectory, chain);
    return isInclude(item) && Array.isArray(resolved)
        ? resolved
        : [resolved];
}

function resolveEntries(value, baseDirectory, chain)
{
    const entries = Object.entries(value).map(([key, member]) => [
        key,
        resolveValue(member, baseDirectory, chain),
    ]);
    return Object.fromEntries(entries);
}

// A path is relative to the file that names it; `chain` lists the files being read.
function resolveValue(value, baseDirectory, chain)
{
    if (isInclude(value))
    {
        const path = includedPath(value, baseDirectory, chain);
        return resolveValue(readJson(path), dirname(path), [
            ...chain,
            path,
        ]);
    }
    if (Array.isArray(value))
    {
        return value.flatMap((item) => resolveListItem(item, baseDirectory, chain));
    }
    if (value !== null && typeof value === 'object')
    {
        return resolveEntries(value, baseDirectory, chain);
    }
    return value;
}

// A request may be a list of sentences; the report shows them as one paragraph.
export function LoadAcceptanceSpec(specPath)
{
    const path = resolve(specPath);
    const spec = resolveValue(readJson(path), dirname(path), [path]);
    if (Array.isArray(spec?.[REQUEST_KEY]))
    {
        spec[REQUEST_KEY] = spec[REQUEST_KEY].join(SENTENCE_JOINER);
    }
    return spec;
}
