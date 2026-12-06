// src/model/ruleVocabCheck.js — the structural rules every rule vocabulary entry obeys.
// Pure: it reads entries and returns problem strings; the build tool and the tests call it.

const KINDS_WITH_HANDLERS = Object.freeze(['conditions', 'values', 'operators', 'actions']);
const HANDLER_FIELD = 'handler';
const MACRO_FIELD = 'macro';
const PRE_DISPATCH_FLAG = 'preDispatch';
const WORDS_FIELD = 'words';
const ID_FIELD = 'id';
const FLAGS_FIELD = 'flags';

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
