// The tag picker's Create tag: the dialog's start, the Master tags entry it writes, what it
// refuses and what the picker offers. The cases live in the JSON fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function readJson(path)
{
    return JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'));
}

const cases = readJson('./fixtures/score-studio-tag-create.json');
const words = readJson('../tools/score-studio/studioText/workspaceInspector.json');
const store = new Map();
globalThis.localStorage ??= {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import(
    '../tools/score-studio/studio/workspace/inspector/tagCreateModel.js'
);
const { CreateOffer } = await import(
    '../tools/score-studio/studio/workspace/inspector/tagsViewModel.js'
);

function fakeStore()
{
    const calls = {
        loaded: [],
        changed: [],
    };
    const root = structuredClone(cases.root);
    return {
        calls,
        Load: async (path) =>
        {
            calls.loaded.push(path);
            return root;
        },
        MarkChanged: (path) => calls.changed.push(path),
    };
}

test('the dialog starts with the category the typed text carries', () =>
{
    for (const row of cases.initial)
    {
        const values = model.InitialValues(row.typed);
        assert.equal(values.group, row.expect.group, row.typed);
        assert.equal(values.id, row.expect.id, row.typed);
    }
});

test('the values make a Master tags entry with empty optional keys left out', () =>
{
    for (const row of cases.entries)
    {
        assert.deepEqual(model.MasterTagFrom(row.values), row.expect);
    }
});

test('an empty or used id is refused in the Master tags words', () =>
{
    for (const row of cases.problems)
    {
        assert.equal(model.TagProblem(row.values, row.existing), row.expect);
    }
});

test('the weight typed is a number, else the default', () =>
{
    for (const row of cases.weights)
    {
        assert.equal(model.WeightOf(row.values), row.expect);
    }
});

test('adding writes one entry to the Master tags file and keeps the others', async () =>
{
    const holder = fakeStore();
    const before = structuredClone(cases.root);
    const entry = model.MasterTagFrom(cases.entries[0].values);
    const root = await model.AddMasterTag(holder, entry);
    assert.deepEqual(holder.calls.loaded, [model.MasterTagsTarget.file]);
    assert.deepEqual(holder.calls.changed, [model.MasterTagsTarget.file]);
    assert.deepEqual(root.tags, [...before.tags, entry]);
    assert.deepEqual(root.disabledTags, before.disabledTags);
});

test('the picker offers Create for a typed name no tag has', () =>
{
    const candidates = cases.offers.candidates.map((id) => ({ id }));
    for (const row of cases.offers.cases)
    {
        assert.equal(CreateOffer(candidates, row.query), row.expect, row.query);
    }
});

test('no-match words do not claim the card holds every match', () =>
{
    assert.doesNotMatch(words.tags.noMatch, /already on the card/);
    assert.match(words.tags.allOnCard, /already on the card/);
    assert.match(words.tags.createTag, /\{text\}/);
});
