// The DO row amount as one formula: the old scale and flat fields read as text, text saves as a
// stat-row formula (the passive-stat row the engine prices), and a bad text saves nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ActionFormulaVocab,
} from '../src/model/actionFormula.js';
import {
    ActionWithFormula,
    FormatAmountFormula,
    ParseAmountFormula,
} from '../tools/score-studio/studio/triggerAmountFormula.js';

const context = {
    ownerId: 'mgt',
    vocab: ActionFormulaVocab([
        {
            id: 'mgt',
            shortLabel: 'MGT',
        },
        {
            id: 'agi',
            shortLabel: 'AGI',
        },
        {
            id: 'con',
            shortLabel: 'CON',
        },
    ]),
};

test('the old scale and flat read as a formula over the rule attribute', () =>
{
    const action = {
        op: 'block',
        scaleByAttribute: true,
        scale: 2,
        flat: 1,
    };
    assert.equal(FormatAmountFormula(action, context), '2×MGT + 1');
});

test('an action that does not scale reads as its flat amount', () =>
{
    const action = {
        op: 'block',
        scaleByAttribute: false,
        flat: 3,
    };
    assert.equal(FormatAmountFormula(action, context), '3');
});

test('2×AGI + 1 saves as a stat-row formula and drops the old fields', () =>
{
    const action = {
        op: 'block',
        scaleByAttribute: true,
        scale: 1,
        flat: 0,
        rounding: 'floor',
    };
    const parsed = ParseAmountFormula('2×AGI + 1', context);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula(action, parsed, context);
    assert.deepEqual(saved, {
        op: 'block',
        formula: {
            base: 1,
            agi: 2,
        },
    });
    assert.equal(FormatAmountFormula(saved, context), '2×AGI + 1');
});

test('a linear node saved by an earlier build still reads', () =>
{
    const action = {
        op: 'block',
        formula: {
            op: 'linear',
            base: 1,
            terms: [
                {
                    var: 'attrValue',
                    coeff: 2,
                },
            ],
        },
    };
    assert.equal(FormatAmountFormula(action, context), '2×MGT + 1');
});

test('a text that does not parse is a failure', () =>
{
    assert.equal(ParseAmountFormula('2×ZZZ', context).ok, false);
    assert.equal(ParseAmountFormula('', context).ok, false);
});

test('a derived stat is a term', () =>
{
    const parsed = ParseAmountFormula('1 + 3×HP', context);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula({ op: 'block' }, parsed, context);
    assert.equal(saved.formula.hp, 3);
    assert.equal(FormatAmountFormula(saved, context), '3×HP + 1');
});
