// The saved layouts and the default choice live in this browser: they survive a reload, a
// ?layout page and old or broken storage. Needs a stubbed localStorage; no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    GetDefaultLayoutKey,
    GetLayoutName,
    GetPanels,
    GetSavedLayouts,
    ResetPanelsStore,
    SetDefaultLayoutKey,
    SetLayoutName,
    SetSavedLayouts,
} from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import { ResetSectionsUi } from '../tools/score-studio/studio/workspace/panels/panelsSectionsModel.js';
import {
    SavePanelsNow,
    StartPanels,
} from '../tools/score-studio/studio/workspace/panels/panelsPersist.js';
import {
    PresetPanels,
    SavedLayoutEntry,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';

const LIBRARY_STORAGE_KEY = 'scoreStudio.workspace.layout.layouts';
const MINE = 'My edit';
const OTHER = 'Other edit';
const PRESET_LETTER = 'b';
const CODING_ID = 'coding';
const store = new Map();

function useStorage(search)
{
  store.clear();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  globalThis.location = { search };
}

function startOver()
{
  ResetPanelsStore();
  ResetSectionsUi();
}

function savedEntry(name)
{
  return SavedLayoutEntry(name, NormalizeLayout(PresetPanels(PRESET_LETTER)), []);
}

function keepTwoLayouts()
{
  useStorage('');
  startOver();
  SetSavedLayouts([savedEntry(MINE), savedEntry(OTHER)]);
  SetDefaultLayoutKey(OTHER);
  SetLayoutName(MINE);
  SavePanelsNow();
}

test('saved layouts, their order and the default choice come back after a reload', () =>
{
  keepTwoLayouts();
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER]);
  assert.deepEqual(GetSavedLayouts()[0].panels, savedEntry(MINE).panels);
  assert.equal(GetDefaultLayoutKey(), OTHER);
  assert.equal(GetLayoutName(), MINE);
});

test('a page opened with ?layout still has the saved layouts and the default choice', () =>
{
  keepTwoLayouts();
  startOver();
  globalThis.location = { search: `?layout=${CODING_ID}` };
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER]);
  assert.equal(GetDefaultLayoutKey(), OTHER);
  assert.ok(GetPanels());
});

test('no stored layouts leaves the list empty and the default unchosen', () =>
{
  useStorage('');
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts(), []);
  assert.equal(GetDefaultLayoutKey(), null);
});

test('broken stored layouts are skipped and a broken record is ignored', () =>
{
  keepTwoLayouts();
  const record = JSON.parse(store.get(LIBRARY_STORAGE_KEY));
  record.savedLayouts.push({ name: 7 }, { name: 'No panels' }, null);
  record.defaultLayout = 5;
  store.set(LIBRARY_STORAGE_KEY, JSON.stringify(record));
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER]);
  assert.equal(GetDefaultLayoutKey(), null);
  store.set(LIBRARY_STORAGE_KEY, '{not json');
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts(), []);
});

test('a stored layout written before names were kept still starts the dock', () =>
{
  keepTwoLayouts();
  const dockKey = [...store.keys()].find((key) => key !== LIBRARY_STORAGE_KEY);
  const dock = JSON.parse(store.get(dockKey));
  delete dock.layoutName;
  store.set(dockKey, JSON.stringify(dock));
  startOver();
  StartPanels();
  assert.equal(GetLayoutName(), null);
  assert.ok(GetPanels());
});
