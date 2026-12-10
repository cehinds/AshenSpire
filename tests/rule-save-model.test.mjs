// The per-rule save helpers, run from JSON cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/rule-save-model.json' with { type: 'json' };
import {
    IsRuleDirty,
    ReadRuleImport,
    RuleSaveData,
} from '../tools/score-studio/studio/ruleSaveModel.js';

const { saved } = fixture;

for (const dirtyCase of fixture.dirtyCases)
{
    test(dirtyCase.name, () =>
    {
        const { attributeId, rule } = dirtyCase;
        assert.equal(IsRuleDirty({
            saved,
            rule,
            attributeId,
        }), dirtyCase.expected);
    });
}

for (const saveCase of fixture.saveCases)
{
    test(saveCase.name, () =>
    {
        const { attributeId, rule } = saveCase;
        const data = RuleSaveData({
            saved,
            rule,
            attributeId,
        });
        const attribute = data.attributes.find(entry => entry.id === attributeId);
        assert.deepEqual(attribute.triggeredRules, saveCase.expectedRules);
        assert.deepEqual(data.coreStats, saved.coreStats);
    });
}

for (const importCase of fixture.importCases)
{
    test(importCase.name, () =>
    {
        assert.deepEqual(ReadRuleImport(importCase.text), importCase.expected);
    });
}

test(fixture.noSavedCopyCase.name, () =>
{
    assert.equal(IsRuleDirty({
        saved: null,
        rule: fixture.noSavedCopyCase.rule,
        attributeId: fixture.noSavedCopyCase.attributeId,
    }), false);
});
