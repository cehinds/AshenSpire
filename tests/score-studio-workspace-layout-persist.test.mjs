// The saved layouts and the default choice live in this browser: they survive a reload, a
// ?layout page and old or broken storage. Needs a stubbed localStorage; no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    GetDefaultLayoutKey,
    GetFoldedKeys,
    GetLayoutName,
    GetPanels,
    GetSavedLayouts,
    ResetPanelsStore,
    SetDefaultLayoutKey,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
    SetSavedLayouts,
} from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import { ResetSectionsUi } from '../tools/score-studio/studio/workspace/panels/panelsSectionsModel.js';
import {
    SavePanelsNow,
    StartPanels,
} from '../tools/score-studio/studio/workspace/panels/panelsPersist.js';
import { FreshStartSafely } from '../tools/score-studio/studio/workspace/panels/panelsLayoutStart.js';
import {
  ForgetSkippedLayouts,
  RestoreLayoutLibrary,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutPersist.js';
import { ResetAllPanels } from '../tools/score-studio/studio/workspace/panels/panelsActions.js';
import {
    BuiltInLayouts,
    FreshStart,
    PresetPanels,
    SavedLayoutEntry,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import {
  ExportableLayouts,
  IsLayoutSmallEnough,
  LayoutBytes,
  MaxLayoutBytes,
  OversizedLayouts,
  RenameSavedLayout,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutLibrary.js';
import { LayoutConfig } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';

const LIBRARY_STORAGE_KEY = 'scoreStudio.workspace.layout.layouts';
const MINE = 'My edit';
const OTHER = 'Other edit';
const PRESET_LETTER = 'b';
const CODING_ID = 'coding';
const store = new Map();

function useStorage(search)
{
  ForgetSkippedLayouts();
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

const OWN_FOLD = 'node:F';
const NO_FOLD_KEYS = [];
const OTHER_PRESET_LETTER = 'c';

function dropDockStorage()
{
  store.delete([...store.keys()].find((name) => name !== LIBRARY_STORAGE_KEY));
}

function codingName()
{
  return BuiltInLayouts().find((layout) => layout.id === CODING_ID).name;
}

function startWithDefault(key, search = '')
{
  keepTwoLayouts();
  SetDefaultLayoutKey(key);
  SavePanelsNow();
  dropDockStorage();
  startOver();
  globalThis.location = { search };
  StartPanels();
}

test('a fresh start with a saved default uses that layout as it was saved', () =>
{
  useStorage('');
  startOver();
  const entry = SavedLayoutEntry(
    OTHER,
    NormalizeLayout(PresetPanels(OTHER_PRESET_LETTER)),
    [OWN_FOLD],
  );
  SetSavedLayouts([savedEntry(MINE), entry]);
  SetDefaultLayoutKey(OTHER);
  SavePanelsNow();
  dropDockStorage();
  startOver();
  StartPanels();
  assert.deepEqual(GetPanels(), entry.panels);
  assert.equal(GetLayoutName(), OTHER);
  assert.deepEqual(GetFoldedKeys(), [OWN_FOLD]);
});

test('a built-in layout can be the default too', () =>
{
  startWithDefault(CODING_ID);
  assert.equal(GetLayoutName(), codingName());
});

test('a page that names a layout beats the chosen default', () =>
{
  startWithDefault(OTHER, `?layout=${CODING_ID}`);
  assert.equal(GetLayoutName(), codingName());
  startWithDefault(OTHER, `?layout=${MINE}`);
  assert.equal(GetLayoutName(), MINE);
});

test('a default that was deleted falls back to the built-in default', () =>
{
  keepTwoLayouts();
  SetSavedLayouts([savedEntry(MINE)]);
  SavePanelsNow();
  dropDockStorage();
  startOver();
  StartPanels();
  const builtIn = FreshStart(null, [], null);
  assert.equal(GetDefaultLayoutKey(), OTHER);
  assert.deepEqual(GetPanels(), builtIn.panels);
  assert.equal(GetLayoutName(), builtIn.name);
});

test('Reset layout goes back to the saved default, folds included', () =>
{
  useStorage('');
  startOver();
  const entry = SavedLayoutEntry(
    MINE,
    NormalizeLayout(PresetPanels(OTHER_PRESET_LETTER)),
    [OWN_FOLD],
  );
  SetSavedLayouts([entry]);
  SetDefaultLayoutKey(MINE);
  SetPanels(NormalizeLayout(PresetPanels(PRESET_LETTER)));
  SetFoldedKeys(NO_FOLD_KEYS);
  SetLayoutName(null);
  ResetAllPanels();
  assert.deepEqual(GetPanels(), entry.panels);
  assert.deepEqual(GetFoldedKeys(), [OWN_FOLD]);
  assert.equal(GetLayoutName(), MINE);
});

test('a corrupt stored layout is dropped, even as the default, and start-up falls back', () =>
{
  keepTwoLayouts();
  const record = JSON.parse(store.get(LIBRARY_STORAGE_KEY));
  record.savedLayouts.push({ name: 'Bad', panels: { tree: 'abc', zones: 5 }, folded: [] });
  record.savedLayouts.push({ name: 'Worse', panels: { tree: { a: null }, zones: {} } });
  record.defaultLayout = 'Bad';
  store.set(LIBRARY_STORAGE_KEY, JSON.stringify(record));
  dropDockStorage();
  startOver();
  globalThis.location = { search: '?layout=Bad' };
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER]);
  startOver();
  globalThis.location = { search: '' };
  StartPanels();
  const builtIn = FreshStart(null, [], null);
  assert.deepEqual(GetPanels(), builtIn.panels);
  ResetAllPanels();
  assert.equal(GetLayoutName(), builtIn.name);
});

test('stored layouts with a cycle or a shared child are dropped, even as the default', () =>
{
  const loops = [
    { P: ['P'] },
    { A: ['B'], B: ['A'] },
    { A: ['X'], B: ['X'] },
  ];
  keepTwoLayouts();
  const record = JSON.parse(store.get(LIBRARY_STORAGE_KEY));
  loops.forEach((tree, index) =>
  {
    record.savedLayouts.push({
      name: `Loop ${index}`,
      panels: { tree, zones: { right: Object.keys(tree) } },
      folded: [],
    });
  });
  record.defaultLayout = 'Loop 0';
  store.set(LIBRARY_STORAGE_KEY, JSON.stringify(record));
  dropDockStorage();
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER]);
  assert.deepEqual(GetPanels(), FreshStart(null, [], null).panels);
});

test('a missing container is dropped but a too-big stored layout is kept', () =>
{
  keepTwoLayouts();
  const record = JSON.parse(store.get(LIBRARY_STORAGE_KEY));
  const big = savedEntry('Big');
  big.panels.dockTitles = { left: 'y'.repeat(MaxLayoutBytes()) };
  const missing = { name: 'Split', panels: { tree: {}, zones: { right: ['SPLIT1'] } }, folded: [] };
  record.savedLayouts.push(big, missing);
  record.defaultLayout = 'Split';
  store.set(LIBRARY_STORAGE_KEY, JSON.stringify(record));
  dropDockStorage();
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE, OTHER, 'Big']);
  assert.equal(OversizedLayouts(GetSavedLayouts()).length, 1);
  assert.equal(ExportableLayouts(GetSavedLayouts()).length, 2);
  assert.deepEqual(GetPanels(), FreshStart(null, [], null).panels);
});

test('a near-cap layout renamed to the longest name is still there after a reload', () =>
{
  useStorage('');
  startOver();
  const panels = NormalizeLayout(PresetPanels(PRESET_LETTER));
  panels.dockTitles = { left: '' };
  const bare = SavedLayoutEntry(MINE, NormalizeLayout(structuredClone(panels)), []);
  panels.dockTitles.left = 'y'.repeat(MaxLayoutBytes() - LayoutBytes(bare));
  const nearCap = SavedLayoutEntry(MINE, NormalizeLayout(panels), []);
  assert.equal(IsLayoutSmallEnough(nearCap), true);
  const longName = 'n'.repeat(LayoutConfig.library.maxNameLength);
  SetSavedLayouts(RenameSavedLayout([nearCap], MINE, longName));
  SavePanelsNow();
  startOver();
  StartPanels();
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [longName]);
  assert.equal(IsLayoutSmallEnough(GetSavedLayouts()[0]), true);
});

test('a stored layout keeps the dock a floating pane came from', () =>
{
  useStorage('');
  startOver();
  const panels = NormalizeLayout(PresetPanels(PRESET_LETTER));
  const home = { key: 'P', index: 0, partner: null, kind: 'zone', axis: 'y', zone: 'left' };
  panels.paneHome = { F: home };
  SetSavedLayouts([SavedLayoutEntry(MINE, panels, [])]);
  SavePanelsNow();
  startOver();
  StartPanels();
  assert.equal(GetSavedLayouts()[0].panels.paneHome.F.zone, 'left');
});

const DEEP_LEVELS = 3000;

function storedRecordWithDeepWell()
{
  const open = '{"type":"split","dir":"row","sizes":[1],"children":[';
  const leaf = '{"type":"group","id":"g1","tabs":["gallery"],"active":"gallery"}';
  const well = open.repeat(DEEP_LEVELS) + leaf + ']}'.repeat(DEEP_LEVELS);
  const panels = JSON.stringify({ ...savedEntry('Deep').panels, well: undefined });
  const deepPanels = `${panels.slice(0, -1)},"well":{"root":${well}}}`;
  const good = JSON.stringify(savedEntry(MINE));
  return `{"savedLayouts":[${good},{"name":"Deep","panels":${deepPanels},"folded":[]}],`
    + '"defaultLayout":"Deep"}';
}

test('a stored layout nested too deep is skipped, kept in storage and never crashes start-up', () =>
{
  useStorage('');
  startOver();
  store.set(LIBRARY_STORAGE_KEY, storedRecordWithDeepWell());
  assert.doesNotThrow(() => StartPanels());
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [MINE]);
  assert.deepEqual(GetPanels(), FreshStart(null, [], null).panels);
  SavePanelsNow();
  assert.ok(store.get(LIBRARY_STORAGE_KEY).includes('"Deep"'));
});

test('one entry that throws while it is read is skipped and kept, and the rest load', () =>
{
  keepTwoLayouts();
  startOver();
  const reader = (entry) =>
  {
    if (entry.name === MINE)
    {
      throw new Error('hostile entry');
    }
    return entry;
  };
  assert.doesNotThrow(() => RestoreLayoutLibrary(reader));
  assert.deepEqual(GetSavedLayouts().map((layout) => layout.name), [OTHER]);
  SavePanelsNow();
  const record = JSON.parse(store.get(LIBRARY_STORAGE_KEY));
  assert.deepEqual(record.savedLayouts.map((layout) => layout.name), [OTHER, MINE]);
});

test('a chosen default that throws when applied gives way to the built-in default', () =>
{
  useStorage('');
  startOver();
  const broken = { name: 'Broken', panels: { tree: 'abc', zones: 5 }, folded: [] };
  const fresh = FreshStartSafely(null, [broken], 'Broken');
  const builtIn = FreshStart(null, [], null);
  assert.deepEqual(fresh.panels, builtIn.panels);
  assert.equal(fresh.name, builtIn.name);
  SetSavedLayouts([broken]);
  SetDefaultLayoutKey('Broken');
  assert.doesNotThrow(() => ResetAllPanels());
  assert.equal(GetLayoutName(), builtIn.name);
});

test('Reset layout with no chosen default is the built-in default', () =>
{
  useStorage('');
  startOver();
  SetPanels(NormalizeLayout(PresetPanels(OTHER_PRESET_LETTER)));
  ResetAllPanels();
  const builtIn = FreshStart(null, [], null);
  assert.deepEqual(GetPanels(), builtIn.panels);
  assert.equal(GetLayoutName(), builtIn.name);
});
