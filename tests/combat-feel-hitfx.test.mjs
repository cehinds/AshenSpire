// The hit flash, squash, knock-back and shake gate, as data (content/hitFx.js).
// The shipped defaults reproduce the old fixed look; the cases come from
// tests/fixtures/combat-feel-hitfx.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HIT_FLASH, SQUASH, KNOCKBACK_PX, hitFxCssVars, hitFxIssues, isSquashed, shakeAllowed, SHAKE_MIN_SHARE } from '../src/content/hitFx.js';
import { combatFeelIssues, hitShakePx, shakePxFor } from '../src/content/combatFeel.js';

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

test('the shipped squash is the authored row, and a squash writes its scales and origin as custom properties', () => {
  assert.deepEqual(SQUASH, withoutNote(authored.squash));
  assert.equal(isSquashed(), authored.squash.scaleX !== 1 || authored.squash.scaleY !== 1);
  const squash = { ...SQUASH, scaleX: cases.squash.scaleX, scaleY: cases.squash.scaleY };
  assert.equal(isSquashed(squash), true);
  const vars = hitFxCssVars(HIT_FLASH, squash);
  for (const [name, value] of Object.entries(cases.squash.vars)) assert.equal(vars[name], value, name);
});

for (const bad of cases.badSquashes)
{
  test(`hitFxIssues names a bad squash: ${bad.label}`, () =>
  {
    const issues = hitFxIssues(HIT_FLASH, { ...SQUASH, ...bad.change });
    assert.ok(issues.some((issue) => issue.includes(bad.mention)), issues.join(' | '));
  });
}

test('every hit keyframe carries the squash, and Reduced motion turns it off', () => {
  const css = readFileSync(new URL('../styles/combat.css', import.meta.url), 'utf8');
  const keyframes = css.match(/@keyframes hit[\w-]*(?<!tint) \{[\s\S]*?\n\}|@keyframes hit[\w-]*-notint \{[^\n]*\}/g) || [];
  assert.ok(keyframes.length >= 5);
  for (const frame of keyframes) assert.match(frame, /scale\(var\(--hit-squash-x, 1\), var\(--hit-squash-y, 1\)\)/, frame.slice(0, 40));
  assert.match(css, /\.reduced-motion \.sprite\.hitflash > :first-child \{ --hit-squash-x: 1; --hit-squash-y: 1; \}/);
});

test('the shipped knock-back is the old fixed distances, written as px custom properties', () => {
  assert.deepEqual(KNOCKBACK_PX, withoutNote(authored.knockbackPx));
  const vars = hitFxCssVars();
  for (const [name, value] of Object.entries(cases.knockbackVars)) assert.equal(vars[name], value, name);
});

for (const bad of cases.badKnockbacks)
{
  test(`hitFxIssues names a bad knock-back: ${bad.label}`, () =>
  {
    const issues = hitFxIssues(HIT_FLASH, SQUASH, { ...KNOCKBACK_PX, ...bad.change });
    assert.ok(issues.some((issue) => issue.includes(bad.mention)), issues.join(' | '));
  });
}

test('the shipped shake gate is the authored share, and a gate of 0 shakes every HP hit', () => {
  assert.equal(SHAKE_MIN_SHARE, authored.shakeMinShare);
  assert.equal(shakeAllowed(1, 100, false, 0), true);
  assert.equal(hitShakePx(7, 0), shakePxFor(7, 0), 'without max HP the old absolute steps decide');
});

for (const row of cases.shakeGate)
{
  test(`shake gate: ${row.label}`, () =>
  {
    assert.equal(shakeAllowed(row.hpLost, row.maxHp, row.crit, row.minShare), row.shakes);
  });
}

test('a gated hit is silent, and a hit over the gate keeps its step', () => {
  const gate = cases.shakeGate.find((row) => row.minShare > 0 && row.shakes && !row.crit && row.maxHp > 0);
  assert.equal(shakeAllowed(gate.hpLost, gate.maxHp, false, gate.minShare), true);
  assert.equal(hitShakePx(gate.hpLost, gate.maxHp), shakePxFor(gate.hpLost, gate.maxHp));
});

for (const bad of cases.badShares)
{
  test(`hitFxIssues names a bad shakeMinShare: ${bad.label}`, () =>
  {
    const issues = hitFxIssues(undefined, undefined, undefined, bad.value);
    assert.ok(issues.some((issue) => issue.includes('shakeMinShare')), issues.join(' | '));
  });
}
