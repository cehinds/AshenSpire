// The New project dialog's Start from choices: read from one JSON file per option, checked, and
// sorted. A file that is missing or wrong is reported by name and the others still load.
import parent from './startOptions.json' with { type: 'json' };
import schema from './startOption.schema.json' with { type: 'json' };
import { CheckSchema } from './schemaCheck.js';
import { StudioText } from '../../studioText.js';

const TEXT_ROOT = 'projects.startOption';
const SNAPSHOT_MARKER = 'scoring';
const RECIPE_MARKER = 'base';
const SNAPSHOT_BASE = 'snapshot';
const NON_ID = /[^a-z0-9]+/g;
const EDGE_DASH = /^-+|-+$/g;
const ID_LENGTH = 44;

function say(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function importJson(url)
{
    return import(url, parent.jsonImportOptions).then(module => module.default);
}

function isObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** An id made from a file or option name: lowercase letters, digits and dashes. */
export function StartOptionIdFrom(name)
{
    const slug = String(name)
        .replace(parent.fileExtension, '')
        .toLowerCase()
        .replace(NON_ID, '-')
        .replace(EDGE_DASH, '')
        .slice(0, ID_LENGTH);
    return slug || parent.idFallback;
}

// A file may be a whole option, just a recipe, or a whole project snapshot.
function wrapped(raw, fileName)
{
    if (!isObject(raw) || 'snapshot' in raw && 'id' in raw)
    {
        return raw;
    }
    const recipe = RECIPE_MARKER in raw && !(SNAPSHOT_MARKER in raw)
        ? raw
        : {
            base: SNAPSHOT_BASE,
            snapshot: raw,
        };
    return {
        id: StartOptionIdFrom(fileName),
        snapshot: recipe,
    };
}

function semanticProblems(option)
{
    const recipe = option.snapshot;
    const problems = [];
    if (!parent.bases.includes(recipe.base))
    {
        problems.push(say('unknownBase', {
            base: recipe.base,
            known: parent.bases.join(', '),
        }));
    }
    for (const name of recipe.clear ?? [])
    {
        if (!(name in parent.clears))
        {
            problems.push(say('unknownClear', {
                name,
                known: Object.keys(parent.clears).join(', '),
            }));
        }
    }
    if (recipe.base === SNAPSHOT_BASE && !isObject(recipe.snapshot))
    {
        problems.push(say('noSnapshot'));
    }
    return problems;
}

/** Every problem with one option file's content, as plain sentences; empty when it is fine. */
export function StartOptionProblems(raw, fileName)
{
    const option = wrapped(raw, fileName);
    const shapeProblems = CheckSchema(option, schema);
    return isObject(option?.snapshot)
        ? [...shapeProblems, ...semanticProblems(option)]
        : shapeProblems;
}

/** The option with its defaults filled in: order last, not default, no hint. */
export function NormalizeStartOption(raw, fileName)
{
    const option = wrapped(raw, fileName);
    const { defaults } = parent;
    return {
        ...option,
        label: option.label ?? (option.labelKey
            ? StudioText(option.labelKey)
            : option.id),
        hint: option.hint ?? (option.hintKey
            ? StudioText(option.hintKey)
            : defaults.hint),
        order: option.order ?? defaults.order,
        default: option.default ?? defaults.default,
        snapshot: {
            ...option.snapshot,
            clear: option.snapshot.clear ?? [],
        },
    };
}

function failure(file, message)
{
    return say('fileProblem', {
        file,
        message,
    });
}

async function loadOne(file, importJsonFile, baseUrl)
{
    let raw;
    try
    {
        raw = await importJsonFile(new URL(file, baseUrl).href);
    }
    catch
    {
        throw new Error(failure(file, say('unreadable')));
    }
    const problems = StartOptionProblems(raw, file);
    if (problems.length)
    {
        throw new Error(failure(file, problems.join(' ')));
    }
    return NormalizeStartOption(raw, file);
}

/**
 * Reads the option files the parent lists: { options (sorted by order), errors (one sentence per
 * file that would not load) }. importJsonFile(url) resolves a parsed JSON file.
 */
export async function LoadStartOptions(
    importJsonFile = importJson,
    baseUrl = import.meta.url,
    files = parent.options,
)
{
    const settled = await Promise.allSettled(
        files.map(file => loadOne(file, importJsonFile, baseUrl)),
    );
    const options = settled
        .filter(result => result.status === 'fulfilled')
        .map(result => result.value)
        .sort((first, second) => first.order - second.order);
    const errors = settled
        .filter(result => result.status === 'rejected')
        .map(result => result.reason.message);
    return {
        options,
        errors,
    };
}

/** The option whose radio starts checked: the one marked default, else the first. */
export function DefaultStartOption(options)
{
    return options.find(option => option.default) ?? options[0];
}

/** One option by id, or undefined. */
export function StartOptionById(options, id)
{
    return options.find(option => option.id === id);
}
