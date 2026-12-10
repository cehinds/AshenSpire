// The DO row amount as one formula: the old scale and flat fields read as text, text saves as a
// stat-row formula (the passive-stat row the engine prices), and a bad text saves nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-studio/amountFormula.json' with { type: 'json' };
import { ActionFormulaVocab } from '../src/model/actionFormula.js';
import {
    ActionWithFormula,
    AmountRow,
    FormatAmountFormula,
    ParseAmountFormula,
} from '../tools/score-studio/studio/triggerAmountFormula.js';

const context = {
    ownerId: fixture.ownerId,
    vocab: ActionFormulaVocab(fixture.attributes),
};

for (const readCase of fixture.readCases)
{
    test(readCase.title, () =>
    {
        assert.equal(FormatAmountFormula(readCase.action, context), readCase.text);
    });
}

test(fixture.saveCase.title, () =>
{
    const { action, text, saved: expected } = fixture.saveCase;
    const parsed = ParseAmountFormula(text, context);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula(action, parsed, context);
    assert.deepEqual(saved, expected);
    assert.equal(FormatAmountFormula(saved, context), text);
});

test(fixture.badCase.title, () =>
{
    fixture.badCase.texts.forEach(text =>
    {
        assert.equal(ParseAmountFormula(text, context).ok, false);
    });
});

test(fixture.derivedCase.title, () =>
{
    const { text, key, weight, formatted } = fixture.derivedCase;
    const parsed = ParseAmountFormula(text, context);
    assert.equal(parsed.ok, true);
    const saved = ActionWithFormula({}, parsed, context);
    assert.equal(saved.formula[key], weight);
    assert.equal(FormatAmountFormula(saved, context), formatted);
});

test(fixture.actionRoundingCase.title, () =>
{
    const { action, shown, text, rounding } = fixture.actionRoundingCase;
    const { roundingKey, defaultRounding } = context.vocab;
    const effective = row => row[roundingKey] ?? defaultRounding;
    assert.equal(FormatAmountFormula(action, context), shown);
    const saved = ActionWithFormula(action, ParseAmountFormula(text, context), context);
    assert.equal(effective(AmountRow(saved, context)), rounding);
});

test(fixture.unreadableNodeCase.title, () =>
{
    fixture.unreadableNodeCase.actions.forEach(action =>
    {
        assert.equal(FormatAmountFormula(action, context), null);
    });
});

test(fixture.repeatedTermCase.title, () =>
{
    const { action, text } = fixture.repeatedTermCase;
    assert.equal(FormatAmountFormula(action, context), text);
});
