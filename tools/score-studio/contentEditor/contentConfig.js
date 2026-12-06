// Loads the Game content tab's JSON config, its `$include` files and section templates (`extends`).
import { ResolveIncludesAsync } from './jsonIncludes.js';

const EDITOR_CONFIG_FILE = 'contentEditor.json';
const EXTENDS_KEY = 'extends';

async function fetchJson(fileName)
{
    const response = await fetch(new URL(`./${fileName}`, import.meta.url));
    return response.json();
}

function resolveTemplate(
    templates,
    name,
    seen,
)
{
    if (seen.includes(name) || !templates[name])
    {
        throw new Error(`Section template "${name}" is missing or extends itself.`);
    }
    const template = templates[name];
    const base = template[EXTENDS_KEY]
        ? resolveTemplate(
            templates,
            template[EXTENDS_KEY],
            [...seen, name],
        )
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
            ? resolveTemplate(
                templates,
                section[EXTENDS_KEY],
                [],
            )
            : {};
        const merged = {
            ...base,
            ...section,
        };
        delete merged[EXTENDS_KEY];
        return merged;
    });
}

// { sections, fieldSets, templates, folderUrl } plus one key per `configFiles` entry.
export async function LoadContentConfig()
{
    const authoredConfig = await fetchJson(EDITOR_CONFIG_FILE);
    const editorConfig = await ResolveIncludesAsync(authoredConfig, fetchJson);
    const files = editorConfig.configFiles;
    const names = Object.keys(files);
    const loaded = await Promise.all(names.map((name) => fetchJson(files[name])));
    const configs = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
    return {
        ...configs,
        sections: ResolveSections(editorConfig),
        fieldSets: editorConfig.fieldSets,
        folderFilters: editorConfig.folderFilters,
        templates: editorConfig.templates,
        folderUrl: new URL('./', import.meta.url),
    };
}
