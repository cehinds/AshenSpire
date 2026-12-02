// Stances are tags in the card editor, read from the approved stance list the game plays.
// Cases come from tests/fixtures/studio-stance-tags.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-stance-tags.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const cardKinds = fixture.cardKindsText.split(' ');

// Studio state reads browser storage at import; an in-memory store stands in for it.
const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
const { TagOptions } = await import('../tools/score-studio/studio/addFeatureList.js');
const {
  ApprovedStanceList,
  AvailableCardKinds,
  StanceTagEntries,
} = await import('../tools/score-studio/studio/stanceTags.js');
const { SetStancesEnabled } = await import('../src/model/stanceList.js');

function offeredLabels()
{
  return new Map(TagOptions().map(([value, label]) => [
    value.slice(fixture.tagValuePrefix.length),
    label,
  ]));
}

test('the game plays an approved stance list the card editor reads', () =>
{
  assert.ok(ApprovedStanceList().length > 0);
});

test('every stance tag is offered with the stance list words', () =>
{
  const offered = offeredLabels();
  for (const [tag, label] of Object.entries(fixture.labelledTags))
  {
    assert.equal(offered.get(tag), label, tag);
  }
});

test('with every stance on, every Card Type stays', () =>
{
  assert.deepEqual(AvailableCardKinds(cardKinds), cardKinds);
});

test('turning a stance off hides its Card Type and its tag', () =>
{
  const off = SetStancesEnabled(ApprovedStanceList(), fixture.turnedOff.ids, false);
  const kinds = AvailableCardKinds(cardKinds, off);
  for (const kind of fixture.turnedOff.hiddenKinds)
  {
    assert.ok(!kinds.includes(kind), kind);
  }
  const disabledTags = StanceTagEntries(off).filter(row => !row.enabled).map(row => row.tag);
  assert.deepEqual(disabledTags.sort(), [...fixture.turnedOff.hiddenTags].sort());
});
