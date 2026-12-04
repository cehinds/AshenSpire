// The dock keeps its layout, folds and section orders between visits, and ?layout=... starts
// from the default.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    IsFolded,
    ResetPanelsStore,
    SetFolded,
} from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import {
    GetSectionOrder,
    ResetSectionsUi,
    SetSectionOrder,
} from '../tools/score-studio/studio/workspace/panels/panelsSectionsModel.js';
import {
    RestoreSavedPanels,
    SavePanelsNow,
} from '../tools/score-studio/studio/workspace/panels/panelsPersist.js';

const FOLD_KEY = 'props:E3';
const ORDER_KEY = 'D:Override|Upgrades';
const ORDER = ['Override', 'Upgrades'];
const store = new Map();

function useStorage(search)
{
  store.clear();
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
  globalThis.location = { search };
}

function startFresh()
{
  ResetPanelsStore();
  ResetSectionsUi();
}

test('a saved fold and section order come back after a reload', () =>
{
  useStorage('');
  startFresh();
  SetFolded(FOLD_KEY, true);
  SetSectionOrder(ORDER_KEY, ORDER);
  SavePanelsNow();
  startFresh();
  assert.equal(IsFolded(FOLD_KEY), false);
  assert.equal(RestoreSavedPanels(), true);
  assert.equal(IsFolded(FOLD_KEY), true);
  assert.deepEqual(GetSectionOrder(ORDER_KEY), ORDER);
});

test('a page opened with ?layout starts from the default and nothing stored is read', () =>
{
  useStorage('');
  startFresh();
  SetFolded(FOLD_KEY, true);
  SavePanelsNow();
  startFresh();
  globalThis.location = { search: '?layout=Default' };
  assert.equal(RestoreSavedPanels(), false);
  assert.equal(IsFolded(FOLD_KEY), false);
});

test('a missing or broken stored layout leaves the default in place', () =>
{
  useStorage('');
  startFresh();
  assert.equal(RestoreSavedPanels(), false);
  store.set('scoreStudio.workspace.layout.dock', '{not json');
  assert.equal(RestoreSavedPanels(), false);
});
