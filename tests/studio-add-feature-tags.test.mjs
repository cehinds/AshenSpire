// Studio's Add feature list offers every counter and stance tag, whatever the card's type.
// The expected tags come from tests/fixtures/studio-add-feature-tags.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_URL_TEXT = './fixtures/studio-add-feature-tags.json';
const FIXTURE_PATH = fileURLToPath(new URL(FIXTURE_URL_TEXT, import.meta.url));
const EDITS_URL_TEXT = '../tools/score-studio/studio/cardInspectorEdits.json';
const EDITS_PATH = fileURLToPath(new URL(EDITS_URL_TEXT, import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const editTable = JSON.parse(readFileSync(EDITS_PATH, 'utf8'));

// Studio state reads browser storage at import; an in-memory store stands in for it.
function memoryStorage()
{
  const store = new Map();
  return {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
}

globalThis.localStorage ??= memoryStorage();
const { TagOptions } = await import('../tools/score-studio/studio/addFeatureList.js');

function offeredTagIds()
{
  return TagOptions().map(([value]) => value.slice(fixture.tagValuePrefix.length));
}

test('the Add feature list offers every counter and stance tag, weighted or not', () =>
{
  const offered = offeredTagIds();
  for (const tagId of fixture.expectedTags)
  {
    assert.ok(offered.includes(tagId), `${tagId} is offered`);
  }
});

test('the always-listed tags and prefixes come from the inspector JSON', () =>
{
  const offered = offeredTagIds();
  const { alwaysListedPrefixes } = editTable.addFeatureTags;
  for (const tagId of fixture.expectedTags)
  {
    const prefixed = alwaysListedPrefixes.some(prefix => tagId.startsWith(prefix));
    assert.ok(prefixed, `${tagId} is listed through a JSON prefix`);
  }
  assert.equal(new Set(offered).size, offered.length, 'each tag is offered once');
});
