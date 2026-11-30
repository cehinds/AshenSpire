// Option lists read from one export of a game module, for catalogs that code extends.
// The status list is one: it joins statuses.json with the statuses the combat rules add.
// Module paths in config are from the repo root; an import resolves them from this folder.
const REPO_ROOT_FROM_HERE = '../../../../';
const KEY_JOIN = '#';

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

/** Imports the source's module once, so its export can be read without waiting. */
export async function LoadModuleSource(source)
{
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
