// The record kinds of the open game, read from its kind files. Studio code asks this registry what
// kinds exist and how each is listed, made and edited; it names no kind of its own.
import config from './kinds.json' with { type: 'json' };

const TOKEN_PATTERN = /\{(\w+)\}/g;
const SECTIONS_SLOT = 'sections';
const PICKER_SLOT = 'picker';

function fileNameOf(kind)
{
    return `${kind.id}${config.fileExtension}`;
}

function fillTokens(text, tokens)
{
    return text.replace(TOKEN_PATTERN, (match, name) => String(tokens[name] ?? match));
}

function problem(key, tokens)
{
    return new Error(fillTokens(config.text[key], tokens));
}

function checkRequired(kind, file)
{
    for (const key of config.required)
    {
        if (!(key in kind))
        {
            throw problem('missingKey', { file, key });
        }
    }
}

function checkUniqueOrder(kinds, slot)
{
    const seen = new Map();
    for (const kind of kinds)
    {
        const position = kind.order[slot];
        if (seen.has(position))
        {
            throw problem(
                'duplicateOrder',
                {
                    first: seen.get(position),
                    second: kind.id,
                    slot,
                    position,
                },
            );
        }
        seen.set(position, kind.id);
    }
}

function targetsOf(kind)
{
    const counted = (kind.tile?.counts ?? []).map(count => count.kind);
    const referenced = (kind.fields ?? [])
        .filter(field => field.kind)
        .map(field => field.kind);
    return [...counted, ...referenced];
}

function checkTargets(kinds)
{
    const ids = new Set(kinds.map(kind => kind.id));
    for (const kind of kinds)
    {
        const missing = targetsOf(kind).find(target => !ids.has(target));
        if (missing)
        {
            throw problem(
                'unknownKind',
                {
                    id: kind.id,
                    target: missing,
                },
            );
        }
    }
}

/** Throws a plain error naming the first thing wrong with a set of kind files. */
export function ValidateKinds(kinds, files = kinds.map(fileNameOf))
{
    kinds.forEach((kind, at) => checkRequired(kind, files[at]));
    kinds.forEach((kind, at) =>
    {
        if (fileNameOf(kind) !== files[at])
        {
            throw problem('idMismatch', { file: files[at], id: kind.id });
        }
    });
    const ids = kinds.map(kind => kind.id);
    const repeated = ids.find((id, at) => ids.indexOf(id) !== at);
    if (repeated)
    {
        throw problem('duplicateId', { id: repeated });
    }
    checkUniqueOrder(kinds, SECTIONS_SLOT);
    checkUniqueOrder(kinds, PICKER_SLOT);
    checkTargets(kinds);
}

function importJson(url)
{
    return import(url, config.jsonImportOptions).then(module => module.default);
}

/**
 * Reads the kind files named by the index under baseUrl and returns the registry: { kinds (in
 * section order), byId }. importJsonFile(url) resolves a parsed JSON file.
 */
export async function LoadKindRegistry(
    importJsonFile = importJson,
    baseUrl = new URL(config.folder, import.meta.url),
)
{
    const index = await importJsonFile(new URL(config.index, baseUrl).href);
    const files = index.kinds.map(id => `${id}${config.fileExtension}`);
    const loaded = await Promise.all(files.map(file => importJsonFile(
        new URL(file, baseUrl).href,
    )));
    ValidateKinds(loaded, files);
    const kinds = Object.freeze(
        [...loaded].sort((first, second) => first.order.sections - second.order.sections),
    );
    return Object.freeze({
        kinds,
        byId: new Map(kinds.map(kind => [kind.id, kind])),
    });
}

/** The address of a file a kind file names, given as a path from the kinds folder. */
export function KindsFolderUrl(path)
{
    return new URL(path, new URL(config.folder, import.meta.url)).href;
}

/** Reads a JSON file a kind file names. */
export function ImportJsonFromKindsFolder(path)
{
    return importJson(KindsFolderUrl(path));
}

/** The URL of the game's containment rules file. */
export function HierarchyUrl()
{
    return KindsFolderUrl(config.hierarchyFile);
}

/** The registry of the open game; loaded once, before any importer of this module runs. */
export const KindRegistry = await LoadKindRegistry();

/** Every kind, in section order. */
export function Kinds()
{
    return KindRegistry.kinds;
}

/** The ids of every kind, in section order. */
export function KindIds()
{
    return KindRegistry.kinds.map(kind => kind.id);
}

/** One kind by id, or undefined. */
export function KindOf(id)
{
    return KindRegistry.byId.get(id);
}

/** True for the id of a kind the registry holds. */
export function IsKind(id)
{
    return KindRegistry.byId.has(id);
}
