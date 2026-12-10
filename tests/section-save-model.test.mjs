// The section save helpers: dirty compare, what each section saves and what a reset restores.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/section-save-model.json' with { type: 'json' };
import {
    IsSectionDirty,
    SectionResetData,
    SectionSaveData,
} from '../tools/score-studio/studio/sectionSaveModel.js';

const { saved, draft } = fixture;
const sources = {
    saved,
    draft,
};

for (const dirtyCase of fixture.dirtyCases)
{
    test(dirtyCase.name, () =>
    {
        const { section, attributeId } = dirtyCase;
        const result = IsSectionDirty({
            saved,
            draft,
            section,
            attributeId,
        });
        assert.equal(result, dirtyCase.expected);
    });
}

test(fixture.cleanCase.name, () =>
{
    const { section, attributeId } = fixture.cleanCase;
    const result = IsSectionDirty({
        saved,
        draft: saved,
        section,
        attributeId,
    });
    assert.equal(result, false);
});

test(fixture.noBaselineCase.name, () =>
{
    const { section, attributeId } = fixture.noBaselineCase;
    const result = IsSectionDirty({
        saved: null,
        draft,
        section,
        attributeId,
    });
    assert.equal(result, fixture.noBaselineCase.expected);
});

for (const saveCase of fixture.saveCases)
{
    test(saveCase.name, () =>
    {
        const { section, attributeId } = saveCase;
        const data = SectionSaveData({
            saved,
            draft,
            section,
            attributeId,
        });
        for (const [key, source] of Object.entries(saveCase.expectedKeys))
        {
            assert.deepEqual(data[key], sources[source][key]);
        }
    });
}

test(fixture.triggerSaveCase.name, () =>
{
    const data = SectionSaveData({
        saved,
        draft,
        section: fixture.triggerSaveCase.section ?? 'triggers',
        attributeId: fixture.triggerSaveCase.attributeId,
    });
    assert.deepEqual(data.attributes, fixture.triggerSaveCase.expectedAttributes);
});

test(fixture.triggerResetCase.name, () =>
{
    const data = SectionResetData({
        saved,
        draft,
        section: fixture.triggerResetCase.section ?? 'triggers',
        attributeId: fixture.triggerResetCase.attributeId,
    });
    assert.deepEqual(data.attributes, fixture.triggerResetCase.expectedAttributes);
});
