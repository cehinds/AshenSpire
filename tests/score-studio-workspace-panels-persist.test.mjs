// The dock keeps its layout, folds and section orders between visits, and ?layout=... starts
// from the default.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    GetPanels,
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
    StartPanels,
} from '../tools/score-studio/studio/workspace/panels/panelsPersist.js';
import {
    ApplyRecipe,
    BuiltInLayouts,
    DefaultPanels,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { PlacedPanel } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';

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

const GALLERY = 'gallery';
const CODE = 'K';
const BOTTOM_PANES = ['L', 'OUT'];

function freshPanels(search)
{
  useStorage(search);
  startFresh();
  StartPanels();
  return GetPanels();
}

test('a fresh start folds the diagnostic dock and restores the saved pin on reload', () =>
{
  const panels = freshPanels('');
  assert.ok(PlacedPanel(panels, 'U'));
  assert.ok(!PlacedPanel(panels, 'F'));
  assert.deepEqual(panels.well.root.tabs, [GALLERY, CODE]);
  assert.equal(panels.well.root.active, GALLERY);
  assert.equal(panels.autoHide.bottom, true);
  panels.autoHide.bottom = false;
  SavePanelsNow();
  startFresh();
  StartPanels();
  assert.equal(GetPanels().autoHide.bottom, false);
  BOTTOM_PANES.forEach((id) => assert.ok(panels.zones.bottom.includes(id)));
});

test('an empty ?layout is the Default layout too', () =>
{
  assert.deepEqual(freshPanels('?layout='), freshPanels(''));
});

test('?layout naming no built-in layout starts from the raw mockup arrangement', () =>
{
  assert.deepEqual(freshPanels('?layout=mockup'), DefaultPanels());
});

test('?layout names a built-in layout by id or shown name, in any case', () =>
{
  const coding = BuiltInLayouts().find((layout) => layout.id === 'coding');
  const expected = DefaultPanels();
  ApplyRecipe(expected, coding);
  assert.deepEqual(freshPanels('?layout=CODING'), expected);
  assert.deepEqual(freshPanels(`?layout=${encodeURIComponent(coding.name)}`), expected);
});
