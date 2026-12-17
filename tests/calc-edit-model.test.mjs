// The calculator's inline edit helpers, run from JSON cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/calc-edit-model.json' with { type: 'json' };
import {
    CalcEditRow,
    IsCalcPartEditable,
    ParseCalcValue,
} from '../tools/score-studio/studio/calcEditModel.js';

for (const parseCase of fixture.parseCases)
{
    test(parseCase.name, () =>
    {
        const parsed = ParseCalcValue(parseCase.text);
        assert.equal(parsed.ok, parseCase.expected.ok);
        if (parseCase.expected.ok)
        {
            assert.equal(parsed.value, parseCase.expected.value);
        }
    });
}

for (const editableCase of fixture.editableCases)
{
    test(editableCase.name, () =>
    {
        assert.equal(IsCalcPartEditable(editableCase), editableCase.expected);
    });
}

for (const editCase of fixture.editCases)
{
    test(editCase.name, () =>
    {
        assert.deepEqual(CalcEditRow(editCase), editCase.expected);
    });
}
