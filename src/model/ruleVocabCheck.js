// src/model/ruleVocabCheck.js — the structural rules every rule vocabulary entry obeys.
// Pure: it reads entries and returns problem strings; the build tool and the tests call it.

const KINDS_WITH_HANDLERS = Object.freeze(['conditions', 'values', 'operators', 'actions']);
const HANDLER_FIELD = 'handler';
const MACRO_FIELD = 'macro';
const PRE_DISPATCH_FLAG = 'preDispatch';
const WORDS_FIELD = 'words';
const ID_FIELD = 'id';
const FLAGS_FIELD = 'flags';
const FIELDS_FIELD = 'fields';
const REQUIRED_FIELD = 'required';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value)
{
    return typeof value === 'string' && value.trim() !== '';
}

function entryProblems(kind, entry, position)
{
    const label = `${kind}[${position}]`;
    if (!isPlainObject(entry))
    {
        return [`${label} is not an object`];
    }
    const problems = [];
    if (!isNonEmptyString(entry[ID_FIELD]))
    {
        problems.push(`${label} has no id`);
    }
    if (!isNonEmptyString(entry[WORDS_FIELD]))
    {
        problems.push(`${label} (${entry[ID_FIELD]}) has no words`);
    }
    if (entry[FLAGS_FIELD] !== undefined && !isPlainObject(entry[FLAGS_FIELD]))
    {
        problems.push(`${label} (${entry[ID_FIELD]}) flags must be an object`);
    }
    const resolvedBeforeHandlers = entry[FLAGS_FIELD]?.[PRE_DISPATCH_FLAG] === true;
    const accepted = entry[FIELDS_FIELD] ?? [];
    const stranded = (entry[REQUIRED_FIELD] ?? []).filter((field) => !accepted.includes(field));
    if (stranded.length > 0)
    {
        problems.push(
            `${label} (${entry[ID_FIELD]}) requires fields it does not accept: `
                + stranded.join(', '),
        );
    }
    const needsHandler = KINDS_WITH_HANDLERS.includes(kind)
        && entry[MACRO_FIELD] === undefined
        && !resolvedBeforeHandlers;
    if (needsHandler && !isNonEmptyString(entry[HANDLER_FIELD]))
    {
        problems.push(`${label} (${entry[ID_FIELD]}) has no handler id`);
    }
    return problems;
}

function duplicateProblems(kind, entries)
{
    const seen = new Set();
    const problems = [];
    for (const entry of entries)
    {
        if (seen.has(entry?.[ID_FIELD]))
        {
            problems.push(`${kind} id '${entry[ID_FIELD]}' appears twice`);
        }
        seen.add(entry?.[ID_FIELD]);
    }
    return problems;
}

/** The problems with one vocabulary's entries: missing id, words or handler, repeated ids. */
export function ValidateVocabulary(kind, entries)
{
    if (!Array.isArray(entries))
    {
        return [`${kind} must be a list of entries`];
    }
    const perEntry = entries.flatMap((entry, position) => entryProblems(kind, entry, position));
    return [...perEntry, ...duplicateProblems(kind, entries)];
}

const MACRO_ID_FIELD = 'id';
const MACRO_BODY_FIELD = 'body';

/** The problems with a conditions macro list: id, words, a body that is a condition object. */
export function ValidateMacros(macros)
{
    if (!Array.isArray(macros))
    {
        return ['macros must be a list'];
    }
    const problems = [];
    macros.forEach((macro, position) =>
    {
        const label = `macros[${position}]`;
        if (!isPlainObject(macro) || !isNonEmptyString(macro[MACRO_ID_FIELD]))
        {
            problems.push(`${label} has no id`);
            return;
        }
        if (!isNonEmptyString(macro[WORDS_FIELD]))
        {
            problems.push(`${label} (${macro[MACRO_ID_FIELD]}) has no words`);
        }
        if (!isPlainObject(macro[MACRO_BODY_FIELD]) || !isNonEmptyString(macro[MACRO_BODY_FIELD].p))
        {
            problems.push(`${label} (${macro[MACRO_ID_FIELD]}) body is not a condition`);
        }
    });
    return [...problems, ...duplicateProblems('macro', macros)];
}

/** The `required` fields of an entry that a use leaves out, as problem strings. */
export function MissingRequiredFields(use, entry, path)
{
    return (entry[REQUIRED_FIELD] ?? [])
        .filter((field) => use[field] === undefined)
        .map((field) => `${path}.${field} is required by '${entry[ID_FIELD]}'`);
}
const CONDITION_KEY = 'p';
const SUBCONDITION_LISTS = Object.freeze(['preds']);
const SUBCONDITION_SINGLES = Object.freeze(['pred']);

function fieldProblems(node, entry, path)
{
    const allowed = new Set([CONDITION_KEY, ...(entry[FIELDS_FIELD] ?? [])]);
    const stray = Object.keys(node)
        .filter((key) => !allowed.has(key))
        .map((key) => `${path}.${key} is not a field of '${node[CONDITION_KEY]}'`);
    return [...stray, ...MissingRequiredFields(node, entry, path)];
}

function subconditions(node, path)
{
    const lists = SUBCONDITION_LISTS
        .filter((key) => Array.isArray(node[key]))
        .flatMap((key) => node[key].map((part, index) => [part, `${path}.${key}[${index}]`]));
    const singles = SUBCONDITION_SINGLES
        .filter((key) => node[key] !== undefined)
        .map((key) => [node[key], `${path}.${key}`]);
    return [...lists, ...singles];
}

/** The problems with a condition tree against the conditions vocabulary: unknown ids and fields. */
export function ValidateConditionTree(node, conditionEntries, path)
{
    if (!isPlainObject(node) || !isNonEmptyString(node[CONDITION_KEY]))
    {
        return [`${path} is not a condition`];
    }
    const entry = conditionEntries.find((row) => row[ID_FIELD] === node[CONDITION_KEY]);
    if (!entry)
    {
        return [`${path} names unknown condition '${node[CONDITION_KEY]}'`];
    }
    const nested = subconditions(node, path)
        .flatMap(([part, partPath]) => ValidateConditionTree(part, conditionEntries, partPath));
    return [...fieldProblems(node, entry, path), ...nested];
}

/** Macro bodies checked recursively against the conditions vocabulary. */
export function ValidateMacroBodies(macros, conditionEntries)
{
    return macros.flatMap((macro) => (
        ValidateConditionTree(
            macro[MACRO_BODY_FIELD],
            conditionEntries,
            `macros.${macro[MACRO_ID_FIELD]}`,
        )
    ));
}
