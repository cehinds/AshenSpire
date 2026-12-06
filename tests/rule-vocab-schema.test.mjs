// The schema's closed sets and the validator's field tables come from the vocabularies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PREDICATES, TRIGGER_EVENTS } from '../src/model/schemas.js';
import { validatePredicate } from '../src/model/validate.js';
import { VOCAB_KINDS, VocabEntries, VocabIds } from '../src/model/ruleVocab.js';

function reportInto(errors)
{
    return {
        err: (path, message) => errors.push({ path, message }),
        nodeIds: new Set(),
    };
}

test('the closed sets are the vocabulary ids, in file order', () =>
{
    assert.deepEqual([...TRIGGER_EVENTS], VocabIds(VOCAB_KINDS.events));
    assert.deepEqual([...PREDICATES], VocabIds(VOCAB_KINDS.conditions));
});

test('a condition accepts its vocabulary fields and refuses any other', () =>
{
    const errors = [];
    validatePredicate({ p: 'random', pct: 50 }, 'rule.if', reportInto(errors));
    assert.deepEqual(errors, []);
    validatePredicate({ p: 'random', pct: 50, fixtureStray: 1 }, 'rule.if', reportInto(errors));
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /Unknown field 'fixtureStray'/);
});

test('a condition id the vocabulary lacks is refused', () =>
{
    const errors = [];
    validatePredicate({ p: 'fixtureMadeUp' }, 'rule.if', reportInto(errors));
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /Unknown predicate 'fixtureMadeUp'/);
});

test('every vocabulary entry carries player-facing words', () =>
{
    for (const kind of Object.values(VOCAB_KINDS))
    {
        const wordless = VocabEntries(kind).filter((entry) => !entry.words);
        assert.deepEqual(wordless, [], kind);
    }
});
