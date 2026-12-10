// The DO row amount as one formula: the old scale and flat fields read as text, text saves as the
// engine's linear formula node, and a bad text saves nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import systemsConfig from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import {
    ActionWithFormula,
    FormatAmountFormula,
    ParseAmountFormula,
} from '../tools/score-studio/studio/triggerAmountFormula.js';

const VIEW = systemsConfig.attributeDefaults.formulaView;
const KEYS = systemsConfig.attributeDefaults.derivedFieldKeys;
const ATTRIBUTES = ['mgt', 'agi', 'con'];
const context = {
    ownerId: 'mgt',
    vocab: {
        attributes: ATTRIBUTES.map(id => (
            {
                id,
                label: id.toUpperCase(),
                name: id,
            }
        )),
        perLevelKey: KEYS.perLevel,
        baseKey: KEYS.base,
        roundingKey: KEYS.rounding,
        defaultRounding: systemsConfig.attributeDefaults.defaultRounding,
        termKeys: [...ATTRIBUTES, KEYS.perLevel],
        roundWords: systemsConfig.attributeDefaults.roundingModes,
        errorCodes: VIEW.errorCodes,
        syntax: {
            ...VIEW.syntax,
            levelLabel: 'Lvl',
        },
    },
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

test('2×AGI + 1 saves as a formula and drops the old fields', () =>
{
    const action = {
        op: 'block',
        scaleByAttribute: true,
        scale: 1,
        flat: 0,
    };
    const parsed = ParseAmountFormula('2×AGI + 1', context);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula(action, parsed, context);
    assert.deepEqual(saved, {
        op: 'block',
        formula: {
            op: 'linear',
            base: 1,
            terms: [
                {
                    var: 'agi',
                    coeff: 2,
                },
            ],
        },
    });
    assert.equal(FormatAmountFormula(saved, context), '2×AGI + 1');
});

test('the rule attribute is the engine variable attrValue', () =>
{
    const parsed = ParseAmountFormula('3×MGT', context);
    const saved = ActionWithFormula({ op: 'block' }, parsed, context);
    assert.equal(saved.formula.terms[0].var, 'attrValue');
});

test('a text that does not parse is a failure', () =>
{
    assert.equal(ParseAmountFormula('2×ZZZ', context).ok, false);
    assert.equal(ParseAmountFormula('', context).ok, false);
});

test('a derived stat named in the vocabulary is a term and saves as its own variable', () =>
{
    const derived = {
        id: 'maxHp',
        label: 'HP',
        name: 'Max HP',
    };
    const withDerived = {
        ...context,
        vocab: {
            ...context.vocab,
            attributes: [...context.vocab.attributes, derived],
            termKeys: ['mgt', 'agi', 'con', 'maxHp', KEYS.perLevel],
        },
    };
    const parsed = ParseAmountFormula('1 + 0.1×HP', withDerived);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula({ op: 'block' }, parsed, withDerived);
    assert.deepEqual(saved.formula.terms, [{ var: 'maxHp', coeff: 0.1 }]);
    assert.equal(FormatAmountFormula(saved, withDerived), '0.1×HP + 1');
});
