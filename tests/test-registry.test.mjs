// tests/test-registry.test.mjs — tests/registry.json switches read the same way everywhere.
// Cases are data in tests/fixtures/test-registry-cases.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BuildRegistry,
  CategoryFor,
  ExtractTestNames,
  FileSelection,
  IsTestFile,
  RegistryPlan,
  RunnerSettings,
  SkipBatches,
  TestNamePattern,
  WalksDirectory,
} from './helpers/test-registry.mjs';
import { JobMatrix } from './helpers/test-shards.mjs';

const CASES = JSON.parse(
  readFileSync(new URL('./fixtures/test-registry-cases.json', import.meta.url), 'utf8'),
);
const ENGINE_SUITE = 'tests/engine.test.js';
const RUNNER_KEY = 'runner';

function plainBatchesOf(files)
{
  return [files];
}

test('test names are read from each source as the runner will see them', () =>
{
  for (const sample of CASES.extraction)
  {
    assert.deepEqual(ExtractTestNames(sample.source), sample.names, sample.source);
  }
});

test('a name pattern matches its runtime names and no others', () =>
{
  for (const sample of CASES.patterns)
  {
    const pattern = new RegExp(TestNamePattern(sample.key));
    for (const name of sample.matches)
    {
      assert.ok(pattern.test(name), `${sample.key} should match ${name}`);
    }
    for (const name of sample.misses)
    {
      assert.ok(!pattern.test(name), `${sample.key} should not match ${name}`);
    }
  }
});

test('category rules place each file by list, prefix and folder', () =>
{
  for (const [path, category] of Object.entries(CASES.categories.expected))
  {
    assert.equal(CategoryFor(CASES.categories.rules, path), category, path);
  }
});

test('a rebuild keeps every switch and reason and drops tests that are gone', () =>
{
  const { previous, sources, expected } = CASES.rebuild;
  const rebuilt = BuildRegistry(previous, new Map(Object.entries(sources)));
  assert.deepEqual(rebuilt.files, expected);
});

test('file, test and category switches give the selection the runner uses', () =>
{
  const { registry, expected } = CASES.selection;
  for (const [path, want] of Object.entries(expected))
  {
    const selection = FileSelection(registry, path);
    assert.equal(selection.run, want.run, path);
    assert.deepEqual(selection.off.map(test => test.name), want.off, path);
  }
});

test('skip patterns never share a run with a file whose enabled test they would hide', () =>
{
  const { registry, files, expected } = CASES.batches;
  const enabled = file => Object.keys(registry.files[file].tests)
    .filter(name => registry.files[file].tests[name]);
  const batches = SkipBatches(files, file => FileSelection(registry, file), enabled);
  assert.deepEqual(batches, expected);
});

test('the run plan lists switched-off files and gives partial batches their own skips', () =>
{
  const { registry, files, isolated, expected } = CASES.plan;
  const plan = RegistryPlan(files, registry, plainBatchesOf, new Set(isolated));
  assert.deepEqual(plan.batches, expected.batches);
  assert.deepEqual(plan.switchedOff.map(off => off.file), expected.switchedOff);
  for (const batch of plan.batches)
  {
    const args = plan.skipArgs.get(batch) ?? [];
    assert.equal(args.length, expected.skipArgCounts[batch.join(',')] ?? 0, batch.join(','));
  }
});

test('the committed registry lists the engine suite and every file has a switch', () =>
{
  const registry = JSON.parse(readFileSync(new URL('./registry.json', import.meta.url), 'utf8'));
  assert.ok(registry.files[ENGINE_SUITE], 'engine suite is listed');
  for (const [path, entry] of Object.entries(registry.files))
  {
    assert.equal(typeof entry.on, 'boolean', `${path} has an on switch`);
    for (const value of Object.values(entry.tests))
    {
      assert.equal(typeof value, 'boolean', `${path} test switches are true or false`);
    }
  }
});

function brokenRegistry(change)
{
  const { registry } = CASES.runner;
  if (change === null)
  {
    return {};
  }
  return {
    [RUNNER_KEY]: {
      ...registry[RUNNER_KEY],
      ...change,
    },
  };
}

test('runner settings read discovery, limits and lanes from the registry block', () =>
{
  const { registry, expected } = CASES.runner;
  const settings = RunnerSettings(registry);
  assert.equal(settings.discovery.suffix, expected.suffix);
  assert.deepEqual([...settings.discovery.skipDirs], expected.skipDirs);
  assert.deepEqual([...settings.discovery.keptDotDirs], expected.keptDotDirs);
  assert.equal(settings.shardLimitMinutes, expected.shardLimitMinutes);
  assert.equal(settings.windowsTestConcurrency, expected.windowsTestConcurrency);
  for (const [lane, entries] of Object.entries(expected.lanes))
  {
    assert.deepEqual([...settings.lanes[lane]], entries, lane);
  }
  assert.deepEqual([...settings.shards.keys()], Object.keys(expected.shards));
  for (const [job, shards] of Object.entries(expected.shards))
  {
    const plan = settings.shards.get(job);
    const read = plan.shards ?? Object.fromEntries(plan.platforms);
    assert.deepEqual(read, shards, job);
    assert.deepEqual(JobMatrix(plan), expected.matrices[job], job);
  }
});

test('discovery walks and matches files the way the runner settings say', () =>
{
  const { discovery } = RunnerSettings(CASES.runner.registry);
  for (const [name, walked] of Object.entries(CASES.runner.walks))
  {
    assert.equal(WalksDirectory(discovery, name), walked, name);
  }
  for (const [name, matched] of Object.entries(CASES.runner.testFiles))
  {
    assert.equal(IsTestFile(discovery, name), matched, name);
  }
});

test('a missing or malformed runner block fails loudly instead of running defaults', () =>
{
  for (const broken of CASES.runner.broken)
  {
    assert.throws(
      () => RunnerSettings(brokenRegistry(broken.change)),
      error => error.message.includes(broken.error),
      broken.error,
    );
  }
});

test('the committed registry carries a readable runner block', () =>
{
  const registry = JSON.parse(readFileSync(new URL('./registry.json', import.meta.url), 'utf8'));
  const settings = RunnerSettings(registry);
  for (const lane of Object.values(settings.lanes))
  {
    for (const [file, reason] of lane)
    {
      assert.ok(IsTestFile(settings.discovery, file), `${file} is a test file`);
      assert.ok(reason, `${file} has its reason`);
    }
  }
});
