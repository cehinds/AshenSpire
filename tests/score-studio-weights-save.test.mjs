// The Studio weights file: a Save writes only weights.json and a reload reads the same data back.
// Every case runs in a throwaway folder, never the checkout.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ReadStudioSave,
  SaveStudioSave,
} from '../tools/score-studio-save.mjs';
import {
  StudioSaveData,
  StudioSaveDir,
  StudioSaveDocument,
  StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';
import {
  ApplyScoringChanges,
  ScoringChanges,
} from '../tools/score-studio/weightsStaging.js';

const tempPrefix = 'ashen-studio-weights-';
const textEncoding = 'utf8';
const pathSeparator = '/';
const fixedTime = '2026-11-30T10:00:00.000Z';
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-weights-save.json', import.meta.url), textEncoding),
);
const weightsName = StudioSaveFileNames.Weights;
const clock = Object.freeze({
  now: () => fixedTime,
  runBuildStep: () => undefined,
});

function withTempRepo(run)
{
  const root = mkdtempSync(join(tmpdir(), tempPrefix));
  try
  {
    return run(root);
  }
  finally
  {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
}

function weightsBody(revision, data)
{
  return {
    revision,
    files: { [weightsName]: StudioSaveDocument(weightsName, data, fixedTime) },
  };
}

test('weights save: writes only weights.json and a reload reads the same data', () =>
{
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    SaveStudioSave(root, weightsBody(revision, fixture.data), clock);
    const studioDir = join(root, ...StudioSaveDir.split(pathSeparator));
    assert.deepEqual(readdirSync(studioDir), ['weights.json']);
    const document = ReadStudioSave(root).files[weightsName];
    assert.deepEqual(StudioSaveData(weightsName, document), fixture.data);
    assert.equal(document.savedAt, fixedTime);
  });
});

for (const refused of fixture.refused)
{
  test(`weights save refuses ${refused.label}`, () =>
  {
    withTempRepo((root) =>
    {
      const { revision } = ReadStudioSave(root);
      const data = {
        ...fixture.data,
        [refused.field]: refused.value,
      };
      assert.throws(
        () => SaveStudioSave(root, weightsBody(revision, data), clock),
        new RegExp(refused.message),
      );
      assert.throws(() => readdirSync(join(root, ...StudioSaveDir.split(pathSeparator))));
    });
  });
}

test('weights save: changes round trip onto the same repo config, a new overrides key too', () =>
{
  const changes = JSON.parse(JSON.stringify(ScoringChanges(fixture.repo, fixture.studio)));
  assert.deepEqual(ApplyScoringChanges(fixture.repo, changes), fixture.studio);
});

test('weights save: a repo change to an untouched value survives the saved changes', () =>
{
  const changes = ScoringChanges(fixture.repo, fixture.studio);
  assert.deepEqual(ApplyScoringChanges(fixture.repoLater, changes), fixture.expectedLater);
});

test('weights save: removing a key the repo already lost does nothing', () =>
{
  const changes = [
    ...ScoringChanges(fixture.repo, fixture.studio),
    fixture.lostRemoval,
  ];
  assert.deepEqual(ApplyScoringChanges(fixture.repoLater, changes), fixture.expectedLater);
});
