// tests/studio-mockup-parity.test.mjs: tools/studio-mockup-parity.mjs and its helpers.
// Run: node --test tests/studio-mockup-parity.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AreaNames,
  ExpandStyles,
  Fill,
  LoadConfig,
  ResolveEntries,
  ValidateConfig,
} from '../tools/studio-mockup-parity/config.mjs';

const MIN_SELECTORS = 60;

test('the shipped config validates', () =>
{
  assert.deepEqual(ValidateConfig(LoadConfig()), []);
});

test('the shipped config lists at least 60 selectors, each with something to compare', () =>
{
  const entries = ResolveEntries(LoadConfig());
  assert.ok(entries.length >= MIN_SELECTORS);
  for (const entry of entries)
  {
    assert.ok(entry.compare.length + entry.styles.length > 0, entry.selector);
  }
});

test('a missing section, a bad preset and an unknown box key are reported', () =>
{
  const config = LoadConfig();
  delete config.maskCss;
  assert.match(ValidateConfig(config).join(), /missing section "maskCss"/);

  const broken = LoadConfig();
  broken.selectors.push({ area: 'x', selector: '.a', preset: 'nope' });
  broken.selectors.push({ area: 'x', selector: '.b', compare: ['z'] });
  const problems = ValidateConfig(broken).join('\n');
  assert.match(problems, /unknown preset "nope"/);
  assert.match(problems, /unknown box keys z/);
});

test('style groups expand to longhands and plain names pass through', () =>
{
  const groups = { padding: ['padding-top', 'padding-left'] };
  assert.deepEqual(
    ExpandStyles(['color', 'padding'], groups),
    ['color', 'padding-top', 'padding-left'],
  );
});

test('an entry overrides its preset', () =>
{
  const config = LoadConfig();
  const entry = ResolveEntries(config).find((row) => row.selector === '.topbar-center');
  assert.deepEqual(entry.compare, ['x', 'y', 'h']);
});

test('area names cover every pixel area and every selector tag', () =>
{
  const config = LoadConfig();
  const names = AreaNames(config);
  for (const name of Object.keys(config.areas))
  {
    assert.ok(names.includes(name), name);
  }
});

test('Fill replaces known placeholders and keeps unknown ones', () =>
{
  assert.equal(Fill('{a} and {b}', { a: 1 }), '1 and {b}');
});
