// The calculator's amount for an attribute action: a stored formula runs through the shared
// evaluator, an old scale and flat action keeps its reading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ActionFormulaVocab } from '../src/model/actionFormula.js';
import { PreviewAmount } from '../tools/score-studio/studio/triggerAmountPreview.js';

const ATTRIBUTES = {
    mgt: 4,
    agi: 5,
};
const context = {
    ownerValue: 4,
    level: 3,
    attributes: ATTRIBUTES,
    values: {
        ...ATTRIBUTES,
        hp: 50,
    },
    vocab: ActionFormulaVocab([
        {
            id: 'mgt',
            shortLabel: 'MGT',
        },
        {
            id: 'agi',
            shortLabel: 'AGI',
        },
    ]),
    defaultRounding: 'floor',
};

test('an old scale and flat action reads as before', () =>
{
    const action = {
        op: 'block',
        scale: 1.5,
        flat: 1,
    };
    assert.equal(PreviewAmount(action, context), 7);
    assert.equal(PreviewAmount({
        ...action,
        scaleByAttribute: false,
    }, context), 1);
});

test('a formula uses the owner, other attributes, the level and derived stats', () =>
{
    const formula = {
        op: 'linear',
        base: 1,
        terms: [
            {
                var: 'attrValue',
                coeff: 2,
            },
            {
                var: 'agi',
                coeff: 1,
            },
            {
                var: 'hp',
                coeff: 0.1,
            },
            {
                var: 'level',
                coeff: 1,
            },
        ],
    };
    assert.equal(PreviewAmount({
        op: 'block',
        formula,
    }, context), 22);
});

test('a stat-row formula uses attributes, the level and derived stats', () =>
{
    const action = {
        op: 'block',
        formula: {
            base: 1,
            mgt: 2,
            agi: 1,
            hp: 0.1,
            perLevel: 1,
        },
    };
    assert.equal(PreviewAmount(action, context), 21);
});
