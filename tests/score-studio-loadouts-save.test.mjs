// The Studio loadouts file: a Save writes the deploy loadouts file in its own shape, and an edit
// round-trips through it. Every case runs in a throwaway folder, never the checkout.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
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
  StudioSaveDocument,
  StudioSaveData,
  StudioSaveDir,
  StudioSaveFiles,
  StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';
import deployConfig from '../tools/deploy-lists.json' with { type: 'json' };

const tempPrefix = 'ashen-studio-loadouts-';
const textEncoding = 'utf8';
const pathSeparator = '/';
const fixedTime = '2026-11-30T10:00:00.000Z';
const fixture = JSON.parse(
  readFileSync(
    new URL('./fixtures/score-studio-loadouts-save.json', import.meta.url),
    textEncoding,
  ),
);
const loadoutsName = StudioSaveFileNames.Loadouts;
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

function loadoutsBody(revision, loadouts)
{
  return {
    revision,
    files: { [loadoutsName]: StudioSaveDocument(loadoutsName, { loadouts }, null) },
  };
}

function readSavedFile(root)
{
  const path = join(root, deployConfig.promotedLoadoutsPath);
  return JSON.parse(readFileSync(path, textEncoding));
}

test('loadouts save: the file lives at the deploy config path in its own shape', () =>
{
  assert.equal(StudioSaveFiles[loadoutsName].path, deployConfig.promotedLoadoutsPath);
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    SaveStudioSave(root, loadoutsBody(revision, fixture.loadouts), clock);
    assert.deepEqual(readSavedFile(root), {
      schema: deployConfig.loadoutsSchema,
      name: deployConfig.loadoutsName,
      loadouts: fixture.loadouts,
    });
    assert.equal(existsSync(join(root, ...StudioSaveDir.split(pathSeparator))), false);
  });
});

test('loadouts save: an edit round-trips through the save path', () =>
{
  withTempRepo((root) =>
  {
    const first = ReadStudioSave(root);
    SaveStudioSave(root, loadoutsBody(first.revision, fixture.loadouts), clock);
    const edited = fixture.loadouts.map((loadout) => ({
      ...loadout,
      itemKeys: fixture.editedItemKeys,
    }));
    const second = ReadStudioSave(root);
    SaveStudioSave(root, loadoutsBody(second.revision, edited), clock);
    assert.deepEqual(readSavedFile(root).loadouts, edited);
    const reloaded = ReadStudioSave(root).files[loadoutsName];
    assert.deepEqual(StudioSaveData(loadoutsName, reloaded).loadouts, edited);
  });
});

for (const refused of fixture.refusedLoadouts)
{
  test(`loadouts save refuses ${refused.label}`, () =>
  {
    withTempRepo((root) =>
    {
      const { revision } = ReadStudioSave(root);
      assert.throws(
        () => SaveStudioSave(root, loadoutsBody(revision, refused.loadouts), clock),
        new RegExp(refused.message),
      );
      assert.equal(existsSync(join(root, deployConfig.promotedLoadoutsPath)), false);
    });
  });
}
