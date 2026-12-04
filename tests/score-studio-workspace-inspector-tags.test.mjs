// The Tags section's adapter (docs/design/studio-mockup-port.md, task 3.6b): the card's tags and
// keywords as chips with their weights, and the tags + Add can still offer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUDIO_URL = '../tools/score-studio/';
const readJson = path => JSON.parse(readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
));
const inspector = readJson('studio/workspace/config/inspector.json');
const words = readJson('studioText/workspaceInspector.json');

const store = new Map();
globalThis.localStorage ??= {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };
// cardEdit.js first: the Studio modules import each other in a ring that starts there.
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/tagsViewModel.js');

const TAG_ENTRIES = {
  'maneuver:strike': { weight: 2 },
  'rank:cantrip': { weight: -2 },
  'school:fire': { multiplier: 1.5 },
};
const KEYWORD_ENTRIES = {
  exhaust: { multiplier: -0.5 },
  innate: { flat: 1 },
};
const GROUPS = {
  Keywords: [['kw:exhaust', 'Keyword: exhaust'], ['kw:innate', 'Keyword: innate']],
  Tags: [
    ['tag:maneuver:strike', 'Strike'],
    ['tag:school:fire', 'Fire'],
    ['tag:school:frost', 'Frost'],
  ],
};

function deps(changes = {})
{
  return {
    shownTagsOf: def => (def.tags || []).filter(tag => !tag.startsWith('camp:')),
    tagEntryOf: tag => TAG_ENTRIES[tag] ?? {},
    keywordEntryOf: keyword => KEYWORD_ENTRIES[keyword] ?? {},
    tipOf: (kind, id) => `${kind} ${id}.`,
    choiceDeps: {
      groupsOf: () => GROUPS,
      recentOf: () => ['tag:school:frost'],
    },
    ...changes,
  };
}

const card = {
  id: 'fixture.tags',
  keywords: ['exhaust'],
  tags: ['camp:spell', 'maneuver:strike', 'rank:cantrip', 'school:fire', 'unweighted:x'],
};

test('a card shows its keywords then its shown tags, each with its weight', () =>
{
  const chips = model.TagChips(card, deps());
  assert.deepEqual(
    chips.map(chip => [chip.id, chip.kind, chip.weightText]),
    [
      ['exhaust', 'keyword', '×-0.5'],
      ['maneuver:strike', 'tag', '+2'],
      ['rank:cantrip', 'tag', '-2'],
      ['school:fire', 'tag', '×1.5'],
      ['unweighted:x', 'tag', '0'],
    ],
  );
});

test('only a tag has a weight to edit; the chip tip says what it does and weighs', () =>
{
  const [keyword, tag] = model.TagChips(card, deps());
  assert.equal(keyword.editable, false);
  assert.equal(keyword.weight, null);
  assert.equal(tag.editable, true);
  assert.equal(tag.weight, 2);
  assert.equal(tag.tip, 'tag maneuver:strike. Weight +2.');
});

test('a flat keyword shows its sign; no card has no chips', () =>
{
  const flat = model.TagChips({ keywords: ['innate'], tags: [] }, deps());
  assert.equal(flat[0].weightText, '+1');
  assert.deepEqual(model.TagChips(null, deps()), []);
});

test('a weight is rounded to two places for reading', () =>
{
  assert.equal(model.SignedWeight(-1 / 3), '-0.33');
  assert.equal(model.SignedWeight(2.5), '+2.5');
  assert.equal(model.TagWeightText({ multiplier: 1 / 3 }), '×0.33');
});

test('a family is the text before the first : or .', () =>
{
  assert.equal(model.TagFamily('maneuver:strike'), 'maneuver');
  assert.equal(model.TagFamily('rank.cantrip'), 'rank');
  assert.equal(model.TagFamily('plain'), 'plain');
});

test('+ Add offers what the card lacks, grouped by family, recent flagged', () =>
{
  const candidates = model.TagCandidates(card, deps());
  assert.deepEqual(
    candidates.map(candidate => candidate.value),
    ['tag:school:frost', 'kw:innate'],
  );
  const [frost, innate] = candidates;
  assert.equal(frost.family, 'school');
  assert.equal(frost.recent, true);
  assert.equal(frost.weightText, '0');
  assert.equal(innate.family, inspector.tagsSection.keywordFamily);
  assert.equal(innate.recent, false);
  assert.equal(innate.weightText, '+1');
});

test('the Tags words exist', () =>
{
  for (const key of ['add', 'addTip', 'search', 'none', 'noMatch', 'recent', 'chipTip'])
  {
    assert.ok(words.tags[key], key);
  }
  assert.ok(words.tags.weightStaged.includes('{name}'));
});
