// The tag picker's Create tag: the dialog's start, the Master tags entry it writes, what it
// refuses and what the picker offers. The cases and every name live in the JSON fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/score-studio-tag-create.json' with { type: 'json' };
import words from '../tools/score-studio/studioText/workspaceInspector.json'
    with { type: 'json' };

const store = new Map();
globalThis.localStorage ??= {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
};
globalThis.location ??= cases.location;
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

test(cases.names.initial, () =>
{
    for (const row of cases.initial)
    {
        const values = model.InitialValues(row.typed);
        assert.equal(values.group, row.expect.group, row.typed);
        assert.equal(values.id, row.expect.id, row.typed);
    }
});

test(cases.names.entries, () =>
{
    for (const row of cases.entries)
    {
        assert.deepEqual(model.MasterTagFrom(row.values), row.expect);
    }
});

test(cases.names.problems, () =>
{
    for (const row of cases.problems)
    {
        assert.equal(model.TagProblem(row.values, row.existing), row.expect);
    }
});

test(cases.names.weights, () =>
{
    for (const row of cases.weights)
    {
        assert.equal(model.WeightOf(row.values), row.expect);
    }
});

test(cases.names.adding, async () =>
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

test(cases.names.offers, () =>
{
    const candidates = cases.offers.candidates.map((id) => ({ id }));
    for (const row of cases.offers.cases)
    {
        assert.equal(CreateOffer(candidates, row.query), row.expect, row.query);
    }
});

test(cases.names.words, () =>
{
    const cardWords = new RegExp(cases.cardWords);
    assert.doesNotMatch(words.tags.noMatch, cardWords);
    assert.match(words.tags.allOnCard, cardWords);
    assert.match(words.tags.createTag, new RegExp(cases.tokenPattern));
});
