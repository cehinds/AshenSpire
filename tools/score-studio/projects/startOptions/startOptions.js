// The New project dialog's Start from choices: read from one JSON file per option, checked, and
// sorted. A file that is missing or wrong is reported by name and the others still load.
import parent from './startOptions.json' with { type: 'json' };
import formatTable from '../projectFormat.json' with { type: 'json' };
import schema from './startOption.schema.json' with { type: 'json' };
import { CheckSchema } from './schemaCheck.js';
import { HasValidScoring } from '../projectFormat.js';
import { StudioText } from '../../studioText.js';

const {
    words,
    keys,
} = parent;
const SNAPSHOT_BASE = parent.snapshotBase;
const NON_ID = /[^a-z0-9]+/g;
const EDGE_DASH = /^-+|-+$/g;

function importJson(url)
{
    return import(url, parent.jsonImportOptions).then(module => module.default);
}

function isObject(value)
{
    return Boolean(value) && typeof value === words.types.object && !Array.isArray(value);
}

/** An id made from a file or option name: lowercase letters, digits and dashes. */
export function StartOptionIdFrom(name)
{
    const slug = String(name)
        .replace(parent.fileExtension, '')
        .toLowerCase()
        .replace(NON_ID, words.idJoiner)
        .replace(EDGE_DASH, '')
        .slice(0, words.idLength);
    return slug || parent.idFallback;
}

function withoutVolatileKeys(snapshot)
{
    const kept = { ...snapshot };
    formatTable.volatileSnapshotKeys.forEach(key => delete kept[key]);
    return kept;
}

function snapshotRecipe(snapshot)
{
    return {
        base: SNAPSHOT_BASE,
        [words.snapshotField]: withoutVolatileKeys(snapshot),
    };
}

function fromSnapshot(snapshot, id, label)
{
    return {
        id,
        ...(label && { label }),
        [words.snapshotField]: snapshotRecipe(snapshot),
    };
}

function withStoredSnapshotCleaned(option)
{
    const recipe = option[words.snapshotField];
    if (!isObject(recipe) || !isObject(recipe[words.snapshotField]))
    {
        return option;
    }
    return {
        ...option,
        [words.snapshotField]: {
            ...recipe,
            [words.snapshotField]: withoutVolatileKeys(recipe[words.snapshotField]),
        },
    };
}

function isSnapshot(value)
{
    return isObject(value) && words.snapshotMarker in value;
}

/** A file as a whole option: it may be one, just a recipe, a project file or a snapshot. */
export function WrapStartOption(raw, fileName)
{
    if (!isObject(raw))
    {
        return raw;
    }
    const fallbackId = StartOptionIdFrom(fileName);
    if (isSnapshot(raw[words.snapshotField]))
    {
        return fromSnapshot(raw[words.snapshotField], raw.id ?? fallbackId, raw.name);
    }
    if (words.snapshotField in raw && words.idField in raw)
    {
        return withStoredSnapshotCleaned(raw);
    }
    if (words.recipeMarker in raw && !isSnapshot(raw))
    {
        return {
            id: fallbackId,
            [words.snapshotField]: raw,
        };
    }
    return fromSnapshot(raw, fallbackId);
}

function semanticProblems(option)
{
    const recipe = option[words.snapshotField];
    const problems = [];
    if (!parent.bases.includes(recipe.base))
    {
        problems.push(StudioText(keys.unknownBase, {
            base: recipe.base,
            known: parent.bases.join(words.listJoiner),
        }));
    }
    // A clear that is not a list is already a schema problem; skip it rather than throw.
    const clearNames = Array.isArray(recipe.clear)
        ? recipe.clear
        : [];
    for (const name of clearNames)
    {
        if (!Object.hasOwn(parent.clears, name))
        {
            problems.push(StudioText(keys.unknownClear, {
                name,
                known: Object.keys(parent.clears).join(words.listJoiner),
            }));
        }
    }
    if (recipe.base === SNAPSHOT_BASE && !isObject(recipe[words.snapshotField]))
    {
        problems.push(StudioText(keys.noSnapshot));
    }
    const stored = recipe[words.snapshotField];
    if (recipe.base === SNAPSHOT_BASE && isObject(stored) && !HasValidScoring(stored))
    {
        problems.push(StudioText(keys.badScoring));
    }
    return problems;
}

/** Every problem with one option file's content, as plain sentences; empty when it is fine. */
export function StartOptionProblems(raw, fileName)
{
    const option = WrapStartOption(raw, fileName);
    const shapeProblems = CheckSchema(option, schema);
    return isObject(option?.[words.snapshotField])
        ? [...shapeProblems, ...semanticProblems(option)]
        : shapeProblems;
}

/** The option with its defaults filled in: order last, not default, no hint. */
export function NormalizeStartOption(raw, fileName)
{
    const option = WrapStartOption(raw, fileName);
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
        [words.snapshotField]: {
            ...option[words.snapshotField],
            clear: option[words.snapshotField].clear ?? [],
        },
    };
}

function failure(file, message)
{
    return StudioText(keys.fileProblem, {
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
        return { error: failure(file, StudioText(keys.unreadable)) };
    }
    const problems = StartOptionProblems(raw, file);
    if (problems.length)
    {
        return { error: failure(file, problems.join(words.sentenceJoiner)) };
    }
    return { option: NormalizeStartOption(raw, file) };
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
    const loaded = await Promise.all(files.map(file => loadOne(file, importJsonFile, baseUrl)));
    const options = loaded
        .filter(result => result.option)
        .map(result => result.option)
        .sort((first, second) => first.order - second.order);
    const errors = loaded
        .filter(result => result.error)
        .map(result => result.error);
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
