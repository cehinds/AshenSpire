// Option lists read from one export of a game module, for catalogs that code extends.
// The status list is one: it joins statuses.json with the statuses the combat rules add.
// Only modules moduleSources.json allows load, and never a path that climbs out with `..`.
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import MODULE_SOURCES from './moduleSources.json' with { type: 'json' };

// Module paths in config are from the repo root; an import resolves them from this folder.
const REPO_ROOT_FROM_HERE = '../../../../';
const KEY_JOIN = '#';
const PATH_SEPARATOR = '/';

const loadedExports = new Map();

function exportKey(source)
{
    return `${source.module}${KEY_JOIN}${source.export}`;
}

/** True for a `{ module, export }` option source. */
export function IsModuleSource(source)
{
    return Boolean(source?.module);
}

function isAllowed(modulePath)
{
    const climbs = String(modulePath).split(PATH_SEPARATOR).includes(MODULE_SOURCES.parentSegment);
    return !climbs && MODULE_SOURCES.allowed.includes(modulePath);
}

/** Imports the source's module once, so its export can be read without waiting. */
export async function LoadModuleSource(source)
{
    if (!isAllowed(source.module))
    {
        throw new Error(FillTemplate(MODULE_SOURCES.refused, { module: source.module }));
    }
    const key = exportKey(source);
    if (loadedExports.has(key))
    {
        return;
    }
    const loaded = await import(`${REPO_ROOT_FROM_HERE}${source.module}`);
    loadedExports.set(key, loaded[source.export]);
}

/** The export a loaded module source names, or undefined before LoadModuleSource. */
export function ModuleSourceValue(source)
{
    return loadedExports.get(exportKey(source));
}
