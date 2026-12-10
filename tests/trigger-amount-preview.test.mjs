// The calculator's amount for an attribute action: a stored formula runs through the shared
// evaluator, an old scale and flat action keeps its reading.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/trigger-studio/amountPreview.json' with { type: 'json' };
import { ActionFormulaVocab } from '../src/model/actionFormula.js';
import { PreviewAmount } from '../tools/score-studio/studio/triggerAmountPreview.js';

const context = {
    ...fixture.context,
    values: {
        ...fixture.context.attributes,
        ...fixture.context.values,
    },
    vocab: ActionFormulaVocab(fixture.attributes),
};

for (const previewCase of fixture.cases)
{
    test(previewCase.title, () =>
    {
        assert.equal(PreviewAmount(previewCase.action, context), previewCase.amount);
    });
}
