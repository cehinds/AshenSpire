// The Classes section's card and armour fields are pickers; a union option source keeps its items
// so each card shows by name. The cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-card-picker.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { RegisterRecordSource } from '../tools/score-studio/contentEditor/formKit/recordSources.js';
import { SourceItems } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

test(fixture.titles.union, async () =>
{
    RegisterRecordSource(fixture.recordsName, () => fixture.records);
    const store = new ContentStore(
        { ReadFile: async () => fixture.text },
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
    await store.Load(fixture.file);
    const items = SourceItems(fixture.source, {
        store,
        sections: [],
    });
    const shown = items.map(({ value, item }) => (
        {
            value,
            name: item.name,
        }
    ));
    assert.deepEqual(shown, fixture.expected);
});

test(fixture.titles.fields, () =>
{
    const section = ResolveSections(EDITOR_CONFIG).find((entry) => entry.id === fixture.sectionId);
    for (const path of fixture.pickerPaths)
    {
        const field = section.fields.find((candidate) => candidate.path === path);
        assert.equal(field.type, fixture.pickerType, path);
        assert.ok(field.from, path);
    }
});

test(fixture.titles.stored, () =>
{
    const stored = fixture.storedCards;
    RegisterRecordSource(stored.recordsName, () => stored.customRecords);
    const isPack = (file) => file.endsWith(stored.packFile);
    const store = {
        Root: (file) => isPack(file)
            ? stored.cards
            : [],
    };
    const sections = ResolveSections(EDITOR_CONFIG);
    const section = sections.find((entry) => entry.id === fixture.sectionId);
    const field = section.fields.find((candidate) => candidate.path === stored.fieldPath);
    const values = SourceItems(field.from, { store, sections }).map(({ value }) => value);
    assert.deepEqual(values, stored.expected);
});

test(fixture.titles.blank, () =>
{
    const section = ResolveSections(EDITOR_CONFIG).find((entry) => entry.id === fixture.sectionId);
    const field = section.fields.find((candidate) => candidate.path === fixture.blankPath);
    assert.equal(field.omitEmpty, true);
    assert.equal(field.emptyText, fixture.blankText);
});
