// A source can drop a leading text off each id and name each id by another column.
// The cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/content-editor-source-labels.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import {
    SourceItems,
    SourceOptions,
} from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

async function context()
{
    const store = new ContentStore(
        { ReadFile: async () => fixture.text },
        UI_CONFIG.sizes.jsonIndent,
        () => {},
    );
    await store.Load(fixture.file);
    return {
        store,
        sections: [],
    };
}

test('dropPrefix lists each matching id without its leading text', async () =>
{
    assert.deepEqual(SourceOptions(fixture.source, await context()), fixture.options);
});

test('the items keep the row, so a picker can show its label column', async () =>
{
    const items = SourceItems(fixture.source, await context());
    const shown = items.map(({ value, item }) => (
        {
            value,
            label: item[fixture.source.labelField],
        }
    ));
    assert.deepEqual(shown, fixture.items);
});
