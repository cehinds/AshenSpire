// The Auto sense text lists the governed stats with their weights; Undo restores the saved one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-sense.json' with { type: 'json' };
import {
    AutoSenseText,
    SavedSense,
} from '../tools/score-studio/studio/attributeSense.js';

for (const autoCase of fixture.autoCases)
{
    test(autoCase.name, () =>
    {
        const text = AutoSenseText({
            attributeId: autoCase.attributeId,
            rules: fixture.rules,
            statLabels: autoCase.statLabelsOverride ?? fixture.statLabels,
        });
        assert.equal(text, autoCase.expected);
    });
}

for (const savedCase of fixture.savedCases)
{
    test(savedCase.name, () =>
    {
        assert.equal(SavedSense(fixture.baseline, savedCase.attributeId), savedCase.expected);
    });
}

test('with no baseline there is nothing to restore', () =>
{
    assert.equal(SavedSense(null, fixture.savedCases[0].attributeId), null);
});
