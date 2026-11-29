// Score Studio's Mechanics sections: the feature field builders, the panels' pure helpers and the
// option source of a folder section. No browser; words and files come from the repo's JSON.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';

const FOLDER = 'content/source/features/defense';
const FOLDER_SECTION = {
    id: 'mechanicsTest',
    folder: FOLDER,
};
const JSON_INDENT = 2;

function storeWith(files)
{
    const store = new ContentStore(null, JSON_INDENT, () =>
    {});
    for (const [path, value] of Object.entries(files))
    {
        store.File(path).Reset(JSON.stringify(value));
    }
    return store;
}

test('a folder section source lists the ids of its open files in path order', () =>
{
    const store = storeWith({
        [`${FOLDER}/ward.json`]: { id: 'ward' },
        [`${FOLDER}/block.json`]: { id: 'block' },
        'content/source/other/poise.json': { id: 'poise' },
    });
    const options = SourceOptions({ section: FOLDER_SECTION.id }, {
        store,
        sections: [FOLDER_SECTION],
        entryValue: {},
    });
    assert.deepEqual(options, [
        'block',
        'ward',
    ]);
});
