// The Add feature search ranks name and id matches and never matches a description.
// Cases are read from tests/fixtures/studio-add-feature-search.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RankAddFeatureOptions } from '../tools/score-studio/studio/addFeatureSearch.js';

const FIXTURE_URL_TEXT = './fixtures/studio-add-feature-search.json';
const FIXTURE_PATH = fileURLToPath(new URL(FIXTURE_URL_TEXT, import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const WORD_BREAK = /\s+/;

for (const searchCase of fixture.cases)
{
  test(`search "${searchCase.search}" lists ${searchCase.expected.length} options`, () =>
  {
    const words = searchCase.search.split(WORD_BREAK);
    const found = RankAddFeatureOptions(fixture.options, words).map(([value]) => value);
    assert.deepEqual(found, searchCase.expected);
  });
}
