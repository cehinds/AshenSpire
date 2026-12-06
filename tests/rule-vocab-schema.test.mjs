// The schema's closed sets and the validator's field tables come from the vocabularies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EFFECT_SPECS, OPCODES, PREDICATES, TRIGGER_EVENTS } from '../src/model/schemas.js';
import { RefusedChoiceEffect } from '../src/model/validate/triggerChoices.js';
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

test('the action ids and effect field tables are the actions vocabulary', () =>
{
    assert.deepEqual([...OPCODES], VocabIds(VOCAB_KINDS.actions));
    assert.deepEqual(Object.keys(EFFECT_SPECS).sort(), [...OPCODES].sort());
    assert.deepEqual(EFFECT_SPECS.damage.required, ['amount']);
});

test('a choosing form is refused when its action entry lists it', () =>
{
    const vocab = {
        actions: [
            { id: 'fixtureAsk', words: 'ask the player', refusedInTriggers: [{ field: 'choose' }] },
            { id: 'fixtureMove', words: 'move things', refusedInTriggers: [{ field: 'mode', value: 'pick' }] },
        ],
    };
    assert.equal(RefusedChoiceEffect({ op: 'fixtureAsk', choose: true }, vocab).field, 'choose');
    assert.equal(RefusedChoiceEffect({ op: 'fixtureAsk' }, vocab), null);
    assert.equal(RefusedChoiceEffect({ op: 'fixtureMove', mode: 'pick' }, vocab).op, 'fixtureMove');
    assert.equal(RefusedChoiceEffect({ op: 'fixtureMove', mode: 'all' }, vocab), null);
    assert.equal(RefusedChoiceEffect({ op: 'fixtureOther', choose: true }, vocab), null);
});

test('the shipped choosing forms are refused from the registry, not from balance', () =>
{
    assert.equal(RefusedChoiceEffect({ op: 'discard', choose: true }).field, 'choose');
    assert.equal(RefusedChoiceEffect({ op: 'moveCards', selection: 'choose' }).field, 'selection');
    assert.equal(RefusedChoiceEffect({ op: 'discard' }), null);
});
