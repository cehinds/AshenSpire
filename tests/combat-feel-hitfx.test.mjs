// The hit flash, squash, knock-back and shake gate, as data (content/hitFx.js).
// The shipped defaults reproduce the old fixed look; the cases come from
// tests/fixtures/combat-feel-hitfx.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HIT_FLASH, hitFxCssVars, hitFxIssues } from '../src/content/hitFx.js';
import { combatFeelIssues } from '../src/content/combatFeel.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/combat-feel-hitfx.json', import.meta.url), 'utf8'));
const authored = JSON.parse(readFileSync(new URL('../games/ashenspire/content/combatFeel.json', import.meta.url), 'utf8'));
const withoutNote = ({ $note, ...rest }) => rest;

test('the hit flash is the authored row, valid, and combatFeelIssues includes it', () => {
  assert.deepEqual(HIT_FLASH, withoutNote(authored.hitFlash));
  assert.deepEqual(hitFxIssues(), []);
  assert.deepEqual(combatFeelIssues(), []);
});

test('the red style is today\'s filter, and the white style swaps only the filter', () => {
  const red = hitFxCssVars({ ...HIT_FLASH, style: 'red' });
  assert.equal(red['--hit-tint-filter'], cases.defaults.hitFlash.redFilter);
  assert.equal(red['--hit-tint-end'], String(cases.defaults.hitFlash.tintEnd));
  const white = hitFxCssVars({ ...HIT_FLASH, style: 'white' });
  assert.equal(white['--hit-tint-filter'], HIT_FLASH.filters.white);
  assert.equal(white['--hit-tint-end'], red['--hit-tint-end']);
});

for (const bad of cases.badFlashes)
{
  test(`hitFxIssues names a bad hit flash: ${bad.label}`, () =>
  {
    const issues = hitFxIssues({ ...HIT_FLASH, ...bad.change });
    assert.ok(issues.some((issue) => issue.includes(bad.mention)), issues.join(' | '));
  });
}
