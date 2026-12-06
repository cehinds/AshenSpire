// src/model/ruleVocab.js — the one generic loader for the rule vocabularies (events, conditions,
// values, operators, actions). The entries are game-package data; the engine, the schema validator
// and Studio all read them here, and the engine checks its handler tables against them at load.
import { ruleVocab as generatedVocab } from '../content/generated/ruleVocab.js';
import { ValidateVocabulary } from './ruleVocabCheck.js';

const HANDLER_FIELD = 'handler';
const FLAGS_FIELD = 'flags';

function freezeDeep(value)
{
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value))
    {
        Object.values(value).forEach(freezeDeep);
        Object.freeze(value);
    }
    return value;
}

freezeDeep(generatedVocab);

/** The shipped vocabularies, frozen. */
export const ruleVocab = generatedVocab;

/** The entries of one vocabulary, in file order. */
export function VocabEntries(kind, vocab = ruleVocab)
{
    return vocab[kind] ?? [];
}

/** The ids of one vocabulary, in file order; `flag` keeps entries whose flag is set. */
export function VocabIds(kind, vocab = ruleVocab, flag = null)
{
    return VocabEntries(kind, vocab)
        .filter((entry) => flag === null || entry[FLAGS_FIELD]?.[flag] === true)
        .map((entry) => entry.id);
}

/** The ids whose flag is exactly `value`, for a flag that can also be switched off. */
export function VocabIdsWhere(kind, flag, value, vocab = ruleVocab)
{
    return VocabEntries(kind, vocab)
        .filter((entry) => entry[FLAGS_FIELD]?.[flag] === value)
        .map((entry) => entry.id);
}

/** One entry by id, or undefined. */
export function VocabEntry(kind, id, vocab = ruleVocab)
{
    return VocabEntries(kind, vocab).find((entry) => entry.id === id);
}

/** The player-facing words of an entry, or undefined for an unknown id. */
export function VocabWords(kind, id, vocab = ruleVocab)
{
    return VocabEntry(kind, id, vocab)?.words;
}

/** Throws when an entry names a handler the engine's table does not hold. */
export function AssertVocabHandlers(kind, handlerTable, vocab = ruleVocab)
{
    const unknown = VocabEntries(kind, vocab)
        .filter((entry) => entry[HANDLER_FIELD] !== undefined)
        .filter((entry) => !Object.hasOwn(handlerTable, entry[HANDLER_FIELD]))
        .map((entry) => `${entry.id} -> ${entry[HANDLER_FIELD]}`);
    if (unknown.length > 0)
    {
        throw new Error(`Rule vocabulary '${kind}' names handlers the engine lacks: ${unknown.join(', ')}`);
    }
}

/** Throws when a vocabulary is structurally wrong (the build tool checks the same rules). */
export function AssertVocabulary(kind, vocab = ruleVocab)
{
    const problems = ValidateVocabulary(kind, VocabEntries(kind, vocab));
    if (problems.length > 0)
    {
        throw new Error(`Rule vocabulary '${kind}': ${problems.join('; ')}`);
    }
}
