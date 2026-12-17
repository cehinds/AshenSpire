// Node loader: reads the component and global defaults that module.json files declare.
import { readFileSync } from 'node:fs';
import paths from './v1Paths.json' with { type: 'json' };

function readModuleFile(moduleId, fileName)
{
    const location = new URL(
        [
            paths.moduleRoot,
            moduleId,
            paths.urlSeparator,
            fileName,
        ].join(''),
        import.meta.url,
    );

    return JSON.parse(readFileSync(location, paths.fileEncoding));
}

function moduleDefaults(moduleId)
{
    const manifest = readModuleFile(moduleId, paths.moduleManifest);

    if (!manifest.componentsSchema)
    {
        return [];
    }

    const schema = readModuleFile(moduleId, manifest.componentsSchema);
    const names = [
        ...(manifest.components ?? []),
        ...(manifest.globals ?? []),
    ];

    return names.map((name) =>
    {
        return [name, schema.properties[name].default];
    });
}

/**
 * Component and global name to default data, from each module's componentsSchema.
 * @param {string[]} [moduleIds] Module ids; defaults to the modules v1Paths.json names.
 * @returns {object} Name to default data.
 */
export function ModuleComponentDefaults(moduleIds = paths.modules)
{
    return Object.fromEntries(moduleIds.flatMap(moduleDefaults));
}
