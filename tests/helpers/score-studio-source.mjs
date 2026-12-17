// Reads Score Studio's composition-root source: studio.js plus every module in its manifest.
// studio.js boots the page on import, so source pins read text instead of importing it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STUDIO_DIRECTORY = fileURLToPath(new URL('../../tools/score-studio/', import.meta.url));
const ENTRY_FILE = 'studio.js';
const MANIFEST_FILE = 'studio/studioModules.json';
const MODULE_DIRECTORY = 'studio';
const MODULE_LOADER_FILE = 'studioModuleLoader.js';
const MODULE_EXTENSION = '.js';
const TOP_LEVEL_FUNCTION = /\n(?:export )?(?:async )?function /g;

function readStudioFile(path)
{
    return readFileSync(join(STUDIO_DIRECTORY, path), 'utf8');
}

/** The manifest's module entries, enabled or not. */
export function StudioModuleEntries()
{
    return JSON.parse(readStudioFile(MANIFEST_FILE)).modules;
}

/** Absolute paths of studio.js and every manifest module. */
export function StudioSourcePaths()
{
    const manifestDirectory = dirname(join(STUDIO_DIRECTORY, MANIFEST_FILE));
    const modulePaths = StudioModuleEntries().map(entry => join(manifestDirectory, entry.path));
    return [
        join(STUDIO_DIRECTORY, ENTRY_FILE),
        ...modulePaths,
    ];
}

/** Modules under studio/ that the manifest does not list; the loader itself is never listed. */
export function UnlistedStudioModules()
{
    const listed = new Set(StudioSourcePaths());
    const moduleDirectory = join(STUDIO_DIRECTORY, MODULE_DIRECTORY);
    return readdirSync(moduleDirectory)
        .filter(name => name.endsWith(MODULE_EXTENSION) && name !== MODULE_LOADER_FILE)
        .map(name => join(moduleDirectory, name))
        .filter(path => !listed.has(path));
}

/** Each composition-root file as { path, text }, studio.js first. */
export function StudioSourceFiles()
{
    return StudioSourcePaths().map(path => ({
        path,
        text: readFileSync(path, 'utf8'),
    }));
}

/** A function's text from its declaration to the next top-level function, or null. */
export function FunctionBodyIn(sourceText, name)
{
    const declaration = new RegExp(`(?:^|\\n)(?:export )?(?:async )?function ${name}\\(`);
    const found = declaration.exec(sourceText);
    if (!found)
    {
        return null;
    }
    const start = found.index;
    const nextFunction = new RegExp(TOP_LEVEL_FUNCTION, 'g');
    nextFunction.lastIndex = start + 1;
    const next = nextFunction.exec(sourceText);
    const end = next
        ? next.index
        : sourceText.length;
    return sourceText.slice(start, end);
}

/** The one composition-root file that declares `name`, as { path, text, body }. */
export function StudioFunction(name)
{
    const matches = StudioSourceFiles()
        .map(file => ({
            ...file,
            body: FunctionBodyIn(file.text, name),
        }))
        .filter(file => file.body !== null);
    assert.equal(matches.length, 1, `${name} is declared in exactly one Score Studio file`);
    return matches[0];
}
