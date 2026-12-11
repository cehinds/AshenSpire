// Loads the Game content tab's JSON config, its `$include` files and section templates (`extends`).
import { ResolveIncludesAsync } from './jsonIncludes.js';
import config from './contentConfig.json' with { type: 'json' };
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';

const EDITOR_CONFIG_FILE = config.editorConfigFile;
const EXTENDS_KEY = config.extendsKey;
const GAME_ROOT_TOKEN = config.gameRootToken;
const PATH_SEPARATOR = config.pathSeparator;
const PATH_FIELDS = config.pathFields;
const TEXT_TYPE = config.types.text;
const OBJECT_TYPE = config.types.object;
const SOURCE_REF_KEY = config.sourceRefKey;
const HERE_URL = config.hereUrl;

/** The game folder Studio edits, from the folder of the editor config's templates file. */
export function GameRootOf(editorConfig)
{
    const templateFile = editorConfig?.templates?.file || '';
    const lastSlash = templateFile.lastIndexOf(PATH_SEPARATOR);
    return lastSlash > 0
        ? templateFile.slice(0, lastSlash)
        : '';
}

// A path field holding the token is filled at any depth, so a join block's homes follow the game.
function expandPathValue(value, gameRoot)
{
    if (Array.isArray(value))
    {
        return value.map((item) => expandPathValue(item, gameRoot));
    }
    if (value === null || typeof value !== OBJECT_TYPE)
    {
        return value;
    }
    const expanded = {};
    for (const [key, item] of Object.entries(value))
    {
        expanded[key] = PATH_FIELDS.includes(key) && typeof item === TEXT_TYPE
            ? item.replaceAll(GAME_ROOT_TOKEN, gameRoot)
            : expandPathValue(item, gameRoot);
    }
    return expanded;
}

function expandGameRoot(section, gameRoot)
{
    return gameRoot
        ? expandPathValue(section, gameRoot)
        : section;
}

async function fetchJson(fileName)
{
    const response = await fetch(new URL(`${HERE_URL}${fileName}`, import.meta.url));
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
        throw new Error(FillTemplate(config.messages.templateLoop, { name }));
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

function expandSourceRefs(value, sources, seen = [])
{
    if (!sources || value === null || typeof value !== OBJECT_TYPE)
    {
        return value;
    }
    if (Array.isArray(value))
    {
        return value.map((item) => expandSourceRefs(item, sources, seen));
    }
    if (typeof value[SOURCE_REF_KEY] === TEXT_TYPE)
    {
        const name = value[SOURCE_REF_KEY];
        if (seen.includes(name) || !sources[name])
        {
            throw new Error(FillTemplate(config.messages.sourceLoop, { name }));
        }
        return expandSourceRefs(sources[name], sources, [...seen, name]);
    }
    const expanded = {};
    for (const [key, item] of Object.entries(value))
    {
        expanded[key] = expandSourceRefs(item, sources, seen);
    }
    return expanded;
}

/** Each section merged over the template it `extends`, own keys winning, without `extends`. */
export function ResolveSections(editorConfig)
{
    const templates = editorConfig.sectionTemplates || {};
    const gameRoot = GameRootOf(editorConfig);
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
        if (merged.optionSources && Array.isArray(merged.fields))
        {
            merged.fields = expandSourceRefs(merged.fields, merged.optionSources);
        }
        return expandGameRoot(merged, gameRoot);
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
        folderUrl: new URL(HERE_URL, import.meta.url),
    };
}
