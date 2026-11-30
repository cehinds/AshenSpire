// Loads the Game content tab's JSON config and resolves section templates (`extends`).
const EDITOR_CONFIG_FILE = 'contentEditor.json';
const EXTENDS_KEY = 'extends';
const OBJECT_TYPE = 'object';

async function fetchJson(fileName)
{
    const response = await fetch(new URL(`./${fileName}`, import.meta.url));
    return response.json();
}

function isPlainObject(value)
{
    return value !== null && typeof value === OBJECT_TYPE && !Array.isArray(value);
}

function resolveTemplate(templates, name, seen)
{
    if (seen.includes(name) || !templates[name])
    {
        throw new Error(`Section template "${name}" is missing or extends itself.`);
    }
    const template = templates[name];
    const base = template[EXTENDS_KEY]
        ? resolveTemplate(templates, template[EXTENDS_KEY], [...seen, name])
        : {};
    return {
        ...base,
        ...template,
    };
}

/** Each section merged over the template it `extends`, own keys winning, without `extends`. */
export function ResolveSections(editorConfig)
{
    const templates = editorConfig.sectionTemplates || {};
    return editorConfig.sections.map((section) =>
    {
        const base = section[EXTENDS_KEY]
            ? resolveTemplate(templates, section[EXTENDS_KEY], [])
            : {};
        const merged = {
            ...base,
            ...section,
        };
        delete merged[EXTENDS_KEY];
        return merged;
    });
}

// { sections, fieldSets, templates, folderUrl } plus one key per `configFiles` entry (ui, api, ship).
export async function LoadContentConfig()
{
    const editorConfig = await fetchJson(EDITOR_CONFIG_FILE);
    const files = editorConfig.configFiles;
    const names = Object.keys(files);
    const loaded = await Promise.all(names.map((name) => fetchJson(files[name])));
    const configs = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
    return {
        ...configs,
        sections: ResolveSections(editorConfig),
        fieldSets: editorConfig.fieldSets,
        templates: editorConfig.templates,
        folderUrl: new URL('./', import.meta.url),
    };
}

/** `own` over `base`: plain objects merge key by key; any other value in `own` replaces. */
export function MergeConfig(base, own)
{
    const merged = { ...base };
    for (const [key, value] of Object.entries(own))
    {
        const bothObjects = isPlainObject(value) && isPlainObject(base[key]);
        merged[key] = bothObjects
            ? MergeConfig(base[key], value)
            : value;
    }
    return merged;
}

/** A config file of this folder merged over the file it `extends`, so a variant holds its tweaks. */
export async function LoadExtendedConfig(fileName, seen = [])
{
    if (seen.includes(fileName))
    {
        throw new Error(`Config file "${fileName}" extends itself.`);
    }
    const own = await fetchJson(fileName);
    if (!own[EXTENDS_KEY])
    {
        return own;
    }
    const base = await LoadExtendedConfig(own[EXTENDS_KEY], [
        ...seen,
        fileName,
    ]);
    const merged = MergeConfig(base, own);
    delete merged[EXTENDS_KEY];
    return merged;
}
