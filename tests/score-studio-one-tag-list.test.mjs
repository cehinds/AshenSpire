// One tag list (owner, 2026-12-11): the card tag picker reads the tag tree the Tags section
// edits, and its Create rows show the typed text. Cases and names are in the JSON fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-one-tag-list.json' with { type: 'json' };
import inspector from '../tools/score-studio/studio/workspace/config/inspector.json'
    with { type: 'json' };
import './helpers/studioStorageGlobal.mjs';
globalThis.location ??= fixture.location;
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const { CreateRowWords } = await import(
    '../tools/score-studio/studio/workspace/inspector/tagsViewModel.js'
);

test(fixture.titles.createRows, () =>
{
    inspector.tagsSection.creators.forEach((creator) =>
    {
        const words = CreateRowWords(creator, fixture.typedText);
        assert.ok(words.label.includes(fixture.typedText), words.label);
        assert.ok(!words.label.includes(fixture.placeholder), words.label);
    });
});

const { state } = await import('../tools/score-studio/studio/studioState.js');
const { DraftTagNodes } = await import('../tools/score-studio/studio/draftTagNodes.js');
const { studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const { TagOptions } = await import('../tools/score-studio/studio/addFeatureList.js');
const { TagChoices } = await import(
    '../tools/score-studio/studio/workspace/inspector/triggerTagChoices.js'
);

function draftTheTree()
{
    state.gameContent = { [fixture.nodesPath]: fixture.nodesCsv };
}

test(fixture.titles.reader, () =>
{
    draftTheTree();
    const ids = DraftTagNodes().map((tag) => tag.id);
    assert.deepEqual(ids, [fixture.draftedId]);
    assert.ok(!ids.includes(fixture.rootId));
    assert.ok(studioRegistries.tags.some((tag) => tag.id === fixture.draftedId));
});

test(fixture.titles.picker, () =>
{
    draftTheTree();
    const labelled = TagOptions().find(([value]) => value === fixture.pickerValue);
    assert.ok(labelled, 'the card tag picker lists the drafted tag');
    assert.ok(labelled[1].includes(fixture.draftedLabel));
    assert.ok(TagChoices().some((choice) => choice.value === fixture.draftedId));
});

test(fixture.titles.noDraft, () =>
{
    state.gameContent = {};
    assert.ok(!studioRegistries.tags.some((tag) => tag.id === fixture.draftedId));
    assert.ok(!TagOptions().some(([value]) => value === fixture.pickerValue));
});
