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
