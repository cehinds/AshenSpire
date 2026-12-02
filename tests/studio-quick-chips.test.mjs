// The quick-add chips show the most recent features first and fill from the defaults.
// Cases come from tests/fixtures/studio-quick-chips.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ChipValues,
  NextRecentFeatures,
} from '../tools/score-studio/studio/quickChips.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-quick-chips.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

test('recent features lead and defaults fill the gap, once each', () =>
{
  assert.deepEqual(ChipValues(fixture.recent, fixture.defaults, fixture.count), fixture.chips);
});

test('an add moves its feature to the front', () =>
{
  const { value, limit, recent } = fixture.added;
  assert.deepEqual(NextRecentFeatures(fixture.recent, value, limit), recent);
});

test('the recent list keeps only its limit', () =>
{
  const { value, limit, recent } = fixture.capped;
  assert.deepEqual(NextRecentFeatures(fixture.recent, value, limit), recent);
});
