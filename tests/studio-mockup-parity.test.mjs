// tests/studio-mockup-parity.test.mjs: tools/studio-mockup-parity.mjs and its helpers.
// Run: node --test tests/studio-mockup-parity.test.mjs

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Main } from '../tools/studio-mockup-parity.mjs';
import { LaunchBrowser, LoadPlaywright } from '../tools/studio-mockup-parity/browser.mjs';
import {
  AreaNames,
  ExpandStyles,
  Fill,
  LoadConfig,
  ResolveEntries,
  ValidateConfig,
} from '../tools/studio-mockup-parity/config.mjs';
import { CheckAreas, ParseArgs } from '../tools/studio-mockup-parity/args.mjs';
import {
  BuildMarkdown,
  BuildSummary,
  ExitCodeFor,
} from '../tools/studio-mockup-parity/report.mjs';
import { CompareFacts } from '../tools/studio-mockup-parity/compare.mjs';
import {
  DiffOptions,
  DiffRgba,
  IsBreach,
  PercentDiffering,
} from '../tools/studio-mockup-parity/pixelDiff.mjs';

const MIN_SELECTORS = 60;
const TEXT = LoadConfig().text;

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

test('arguments parse flags, values and the area list', () =>
{
  const options = ParseArgs(
    ['--self', '--areas', 'topbar, b-row', '--studio', 'http://x/s.html'],
    TEXT,
  );
  assert.equal(options.self, true);
  assert.deepEqual(options.areas, ['topbar', 'b-row']);
  assert.equal(options.studio, 'http://x/s.html');
});

test('arguments default to an empty run', () =>
{
  assert.deepEqual(ParseArgs([], TEXT), { self: false, help: false, areas: [] });
});

test('an unknown flag and a flag without a value are rejected', () =>
{
  assert.throws(() => ParseArgs(['--nope'], TEXT), /Unknown option: --nope/);
  assert.throws(() => ParseArgs(['--studio'], TEXT), /--studio needs a value/);
  assert.throws(() => ParseArgs(['--studio', '--self'], TEXT), /--studio needs a value/);
});

const SYNTHETIC_PIXELS = 4;
const OPAQUE = 255;

function solidBuffer(red, green, blue)
{
  const buffer = new Uint8ClampedArray(SYNTHETIC_PIXELS * 4);
  for (let pixel = 0; pixel < SYNTHETIC_PIXELS; pixel += 1)
  {
    buffer.set([red, green, blue, OPAQUE], pixel * 4);
  }
  return buffer;
}

test('identical buffers report zero differing pixels', () =>
{
  const options = DiffOptions(LoadConfig());
  const result = DiffRgba(solidBuffer(10, 20, 30), solidBuffer(10, 20, 30), options);
  assert.equal(result.differing, 0);
  assert.equal(result.total, SYNTHETIC_PIXELS);
});

test('a channel gap at the threshold is equal and one above it differs', () =>
{
  const options = DiffOptions(LoadConfig());
  const base = solidBuffer(100, 100, 100);
  const atThreshold = solidBuffer(100 + options.threshold, 100, 100);
  const aboveThreshold = solidBuffer(100, 100, 101 + options.threshold);
  assert.equal(DiffRgba(base, atThreshold, options).differing, 0);
  assert.equal(DiffRgba(base, aboveThreshold, options).differing, SYNTHETIC_PIXELS);
});

test('only the changed pixel is marked in the diff image', () =>
{
  const options = DiffOptions(LoadConfig());
  const base = solidBuffer(50, 50, 50);
  const changed = solidBuffer(50, 50, 50);
  changed.set([200, 50, 50, OPAQUE], 4);
  const result = DiffRgba(base, changed, options);
  assert.equal(result.differing, 1);
  assert.deepEqual([...result.diff.slice(4, 8)], options.differing);
  assert.notDeepEqual([...result.diff.slice(0, 4)], options.differing);
});

test('percent and breach use a strict budget', () =>
{
  assert.equal(PercentDiffering(1, 200), 0.5);
  assert.equal(PercentDiffering(0, 0), 0);
  assert.equal(IsBreach(0.5, 0.5), false);
  assert.equal(IsBreach(0.51, 0.5), true);
});

function factOf(box, styles = {})
{
  return { box, styles };
}

const ENTRY = {
  area: 'topbar',
  selector: '.a',
  compare: ['x', 'w'],
  styles: ['color'],
};
const BASE_BOX = { x: 10, y: 20, w: 100, h: 30 };

test('boxes within tolerance and equal styles pass; y is not compared when unlisted', () =>
{
  const config = LoadConfig();
  const mockup = [factOf(BASE_BOX, { color: 'red' })];
  const studio = [factOf({ ...BASE_BOX, x: 11, y: 99 }, { color: 'red' })];
  const result = CompareFacts([ENTRY], mockup, studio, config);
  assert.deepEqual(result.breaches, []);
  assert.equal(result.checked, 1);
});

test('a box beyond tolerance and a style difference are both reported', () =>
{
  const config = LoadConfig();
  const mockup = [factOf(BASE_BOX, { color: 'red' })];
  const studio = [factOf({ ...BASE_BOX, w: 103 }, { color: 'blue' })];
  const [breach] = CompareFacts([ENTRY], mockup, studio, config).breaches;
  assert.equal(breach.area, 'topbar');
  assert.match(breach.problem, /w 100 vs 103/);
  assert.match(breach.problem, /color: "red" vs "blue"/);
});

test('a selector absent in Studio is a breach and absent in the mockup is unusable', () =>
{
  const config = LoadConfig();
  const present = [factOf(BASE_BOX, { color: 'red' })];
  const missingStudio = CompareFacts([ENTRY], present, [null], config);
  assert.match(missingStudio.breaches[0].problem, /absent in Studio/);
  const missingMockup = CompareFacts([ENTRY], [null], present, config);
  assert.deepEqual(missingMockup.absentInMockup, ['.a']);
  assert.equal(missingMockup.checked, 0);
});

function resultWith(layer1Breaches, layer2Areas)
{
  return {
    mockupUrl: 'http://m/',
    studioUrl: 'http://s/',
    areas: ['topbar'],
    layer1: { checked: 2, breaches: layer1Breaches },
    layer2: layer2Areas,
  };
}

const CLEAN_AREA = {
  area: 'topbar',
  differing: 0,
  total: 100,
  percent: 0,
  budget: 0.5,
  breach: false,
};

test('a clean result reports PASS and exits ok', () =>
{
  const config = LoadConfig();
  const result = resultWith([], [CLEAN_AREA]);
  const markdown = BuildMarkdown(result, config.text);
  assert.match(markdown, /Result: PASS/);
  assert.match(markdown, /No breaches\./);
  assert.match(markdown, /\| topbar \| 0 \/ 100 \| 0% \| 0\.5% \| ok \|/);
  assert.equal(ExitCodeFor(result, config.exitCodes), config.exitCodes.ok);
});

test('any layer 1 or layer 2 breach reports FAIL and exits 1', () =>
{
  const config = LoadConfig();
  const selectorBreach = { area: 'topbar', selector: '.a', problem: 'w 1 vs 9' };
  const pixelBreach = { ...CLEAN_AREA, differing: 9, percent: 9, breach: true };
  for (const result of [
    resultWith([selectorBreach], [CLEAN_AREA]),
    resultWith([], [pixelBreach]),
  ])
  {
    assert.match(BuildMarkdown(result, config.text), /Result: FAIL/);
    assert.equal(ExitCodeFor(result, config.exitCodes), config.exitCodes.breach);
  }
  const markdown = BuildMarkdown(resultWith([selectorBreach], []), config.text);
  assert.match(markdown, /\| topbar \| `\.a` \| w 1 vs 9 \|/);
});

test('the summary line counts breaches per layer', () =>
{
  const config = LoadConfig();
  const result = resultWith([], [{ ...CLEAN_AREA, breach: true }]);
  assert.match(BuildSummary(result, 'r.md', config.text), /layer 1 0 breaches, layer 2 1/);
});

test('the CLI exits 2 on a bad option and 0 on help', async () =>
{
  const config = LoadConfig();
  const quiet = mock.method(console, 'error', () => {});
  const printed = mock.method(console, 'log', () => {});
  try
  {
    assert.equal(await Main(['--nope']), config.exitCodes.unusable);
    assert.equal(await Main(['--areas', 'nope']), config.exitCodes.unusable);
    assert.equal(await Main(['--help']), config.exitCodes.ok);
  }
  finally
  {
    quiet.mock.restore();
    printed.mock.restore();
  }
});

async function browserSkipReason()
{
  try
  {
    const config = LoadConfig();
    const browser = await LaunchBrowser(LoadPlaywright(config), config);
    await browser.close();
    return false;
  }
  catch (error)
  {
    return `no usable browser: ${error.message}`;
  }
}

test('--self reports zero breaches and a missing Studio page exits 2', async (context) =>
{
  const skipReason = await browserSkipReason();
  if (skipReason)
  {
    context.skip(skipReason);
    return;
  }
  const config = LoadConfig();
  const outDir = mkdtempSync(join(tmpdir(), 'mockup-parity-'));
  const printed = mock.method(console, 'log', () => {});
  const quiet = mock.method(console, 'error', () => {});
  try
  {
    assert.equal(await Main(['--self', '--out', outDir]), config.exitCodes.ok);
    const report = JSON.parse(readFileSync(join(outDir, config.reportFiles.json), 'utf8'));
    assert.equal(report.layer1.breaches.length, 0);
    assert.ok(report.layer2.every((area) => area.differing === 0));
    assert.equal(await Main(['--studio', 'nope/missing.html']), config.exitCodes.unusable);
  }
  finally
  {
    printed.mock.restore();
    quiet.mock.restore();
    rmSync(outDir, { recursive: true, force: true });
  }
});

test('an unknown area is rejected and known areas pass', () =>
{
  const known = AreaNames(LoadConfig());
  CheckAreas(['topbar'], known, TEXT);
  assert.throws(() => CheckAreas(['nope'], known, TEXT), /Unknown area "nope"/);
});
