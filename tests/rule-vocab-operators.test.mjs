// The comparison operators come from the operators vocabulary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CompareNumbers, OperatorHandlers } from '../src/model/compareOperators.js';
import { AssertVocabHandlers, VOCAB_KINDS, VocabIds } from '../src/model/ruleVocab.js';

const CASES = {
    lt: [[1, 2, true], [2, 2, false], [3, 2, false]],
    le: [[1, 2, true], [2, 2, true], [3, 2, false]],
    eq: [[1, 2, false], [2, 2, true], [3, 2, false]],
    ne: [[1, 2, true], [2, 2, false], [3, 2, true]],
    ge: [[1, 2, false], [2, 2, true], [3, 2, true]],
    gt: [[1, 2, false], [2, 2, false], [3, 2, true]],
};

test('the shipped operators are the six comparisons', () =>
{
    assert.deepEqual(VocabIds(VOCAB_KINDS.operators), Object.keys(CASES));
    assert.doesNotThrow(() => AssertVocabHandlers(VOCAB_KINDS.operators, OperatorHandlers()));
});

for (const [operator, rows] of Object.entries(CASES))
{
    test(`${operator} compares as its vocabulary entry says`, () =>
    {
        for (const [left, right, expected] of rows)
        {
            assert.equal(CompareNumbers(operator, left, right), expected, `${left} ${operator} ${right}`);
        }
    });
}

test('an unknown operator or a non-number side is false', () =>
{
    assert.equal(CompareNumbers('fixtureMadeUp', 1, 1), false);
    assert.equal(CompareNumbers('eq', undefined, 1), false);
    assert.equal(CompareNumbers('eq', 1, Number.NaN), false);
});

test('a new operator is a data edit', () =>
{
    const vocab = {
        operators: [{ id: 'fixtureFar', words: 'is far from', handler: 'compareNumbers', accepts: [-1, 1] }],
    };
    assert.equal(CompareNumbers('fixtureFar', 1, 5, vocab), true);
    assert.equal(CompareNumbers('fixtureFar', 5, 5, vocab), false);
});
