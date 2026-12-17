// The Studio decks file: a Save writes only decks.json and a reload reads the same decks back.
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
  StudioSaveDir,
  StudioSaveDocument,
  StudioSaveFiles,
  StudioSaveFileNames,
  StudioSaveData,
} from '../tools/score-studio/studioSaveFiles.js';

const tempPrefix = 'ashen-studio-decks-';
const textEncoding = 'utf8';
const pathSeparator = '/';
const fixedTime = '2026-11-30T10:00:00.000Z';
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/score-studio-decks-save.json', import.meta.url), textEncoding),
);
const decksName = StudioSaveFileNames.Decks;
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

function decksBody(revision, decks, classes = undefined)
{
  return {
    revision,
    files: { [decksName]: StudioSaveDocument(decksName, { decks, classes }, fixedTime) },
  };
}

test('decks save: writes only decks.json and a reload reads the same decks', () =>
{
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    SaveStudioSave(root, decksBody(revision, fixture.decks), clock);
    const studioDir = join(root, ...StudioSaveDir.split(pathSeparator));
    assert.deepEqual(readdirSync(studioDir), ['decks.json']);
    const reloaded = ReadStudioSave(root);
    const document = reloaded.files[decksName];
    assert.deepEqual(StudioSaveData(decksName, document).decks, fixture.decks);
    assert.equal(document.savedAt, fixedTime);
    assert.equal(StudioSaveFiles[decksName].path.endsWith('/decks.json'), true);
  });
});

test('decks save: the custom classes ride in decks.json and read back', () =>
{
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    SaveStudioSave(root, decksBody(revision, fixture.decks, fixture.classes), clock);
    const document = ReadStudioSave(root).files[decksName];
    assert.deepEqual(StudioSaveData(decksName, document).classes, fixture.classes);
  });
});

test('decks save: a file sent as JSON without classes is accepted', () =>
{
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    const body = JSON.parse(JSON.stringify(decksBody(revision, fixture.decks)));
    assert.equal('classes' in body.files[decksName], false);
    SaveStudioSave(root, body, clock);
    assert.deepEqual(StudioSaveData(decksName, ReadStudioSave(root).files[decksName]).decks, fixture.decks);
  });
});

test('decks save: an explicit empty classes list is written and read back', () =>
{
  withTempRepo((root) =>
  {
    const { revision } = ReadStudioSave(root);
    SaveStudioSave(root, decksBody(revision, fixture.decks, []), clock);
    const document = ReadStudioSave(root).files[decksName];
    assert.deepEqual(document.classes, []);
  });
});

for (const refused of fixture.refusedClasses)
{
  test(`decks save refuses classes that are ${refused.label}`, () =>
  {
    withTempRepo((root) =>
    {
      const { revision } = ReadStudioSave(root);
      assert.throws(
        () => SaveStudioSave(root, decksBody(revision, fixture.decks, refused.classes), clock),
        new RegExp(refused.message),
      );
    });
  });
}

for (const refused of fixture.refusedDecks)
{
  test(`decks save refuses ${refused.label}`, () =>
  {
    withTempRepo((root) =>
    {
      const { revision } = ReadStudioSave(root);
      assert.throws(
        () => SaveStudioSave(root, decksBody(revision, refused.decks), clock),
        new RegExp(refused.message),
      );
      assert.throws(() => readdirSync(join(root, ...StudioSaveDir.split(pathSeparator))));
    });
  });
}
