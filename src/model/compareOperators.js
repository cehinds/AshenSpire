// src/model/compareOperators.js — the handler table behind the operators vocabulary.
// The operators vocabulary (the game package's rules/vocab/operators.json) names one handler for
// every comparison; each entry's `accepts` lists the signs of (left - right) that make it true,
// so a new comparison is a data edit.
import { AssertVocabHandlers, VOCAB_KINDS, VocabEntry } from './ruleVocab.js';

const ACCEPTS_FIELD = 'accepts';

function compareNumbers(entry, left, right)
{
    return (entry[ACCEPTS_FIELD] ?? []).includes(Math.sign(left - right));
}

/** Handler id to handler: the one code list of the operator vocabulary. */
export function OperatorHandlers()
{
    return Object.freeze({ compareNumbers });
}

AssertVocabHandlers(VOCAB_KINDS.operators, OperatorHandlers());

/** Whether `left <operator> right` holds; false for an unknown operator or a non-number side. */
export function CompareNumbers(operatorId, left, right, vocab)
{
    const entry = VocabEntry(VOCAB_KINDS.operators, operatorId, vocab);
    if (!entry || !Number.isFinite(left) || !Number.isFinite(right))
    {
        return false;
    }
    return OperatorHandlers()[entry.handler](entry, left, right);
}
