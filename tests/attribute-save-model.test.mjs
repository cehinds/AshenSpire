// The per-attribute save helpers: dirty compare, the single-attribute payload, export, import.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-save-model.json' with { type: 'json' };
import {
    AttributeExportDocument,
    DirtyAttributeIds,
    IsAttributeDirty,
    ReadAttributeImport,
    SingleAttributeSave,
} from '../tools/score-studio/studio/attributeSaveModel.js';

const check = attribute => (
    attribute.label
        ? null
        : fixture.checkMessage
);

for (const dirtyCase of fixture.dirtyCases)
{
    test(dirtyCase.name, () =>
    {
        assert.equal(IsAttributeDirty(fixture.baseline, dirtyCase.attribute), dirtyCase.expected);
    });
}

test(fixture.dirtyIdsCase.name, () =>
{
    const ids = DirtyAttributeIds(fixture.baseline, fixture.dirtyIdsCase.attributes);
    assert.deepEqual(ids, fixture.dirtyIdsCase.expected);
});

for (const saveCase of fixture.saveCases)
{
    test(saveCase.name, () =>
    {
        assert.deepEqual(SingleAttributeSave(fixture.baseline, saveCase.attribute), saveCase.expected);
    });
}

test(fixture.reorderCase.name, () =>
{
    const { attribute, draft, expected } = fixture.reorderCase;
    assert.deepEqual(SingleAttributeSave(fixture.baseline, attribute, draft), expected);
});

test(fixture.exportCase.name, () =>
{
    const document = AttributeExportDocument(fixture.exportCase.attribute, fixture.exportCase.rules);
    assert.deepEqual(document, fixture.exportCase.expected);
});

for (const importCase of fixture.importCases)
{
    test(importCase.name, () =>
    {
        const result = ReadAttributeImport(importCase.text, importCase.currentId, check);
        assert.deepEqual(result, importCase.expected);
    });
}
