// The dock's layouts by name: built-ins and saved layouts, their storage, the limit, repair of a
// stale save, and the manager that applies, saves, renames, deletes and resets them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REGISTRY } from './helpers/dock-registry.mjs';
import { DockLayout } from '../tools/score-studio/studio/dock/dockLayout.js';
import {
  ArrangementKey,
  DockLayoutBook,
} from '../tools/score-studio/studio/dock/dockLayoutBook.js';
import { DockLayoutManager } from '../tools/score-studio/studio/dock/dockLayoutManager.js';
import {
  DockLayoutShortcutNumber,
  HandleDockLayoutShortcut,
} from '../tools/score-studio/studio/dock/dockShortcuts.js';
import { withKitDom } from './helpers/dom.mjs';

const DOCK_DIR = '../tools/score-studio/studio/dock/';
const readDockJson = (name) => JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}${name}`, import.meta.url), 'utf8'),
);
const LAYOUTS = readDockJson('dockLayouts.json');
const WORKSPACE = readDockJson('dockWorkspace.json');
const BOOK = WORKSPACE.layoutBook;

function memoryStorage(initial = {})
{
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

const newBook = (storage = memoryStorage()) => new DockLayoutBook({
  storage,
  registry: REGISTRY,
  layoutsConfig: LAYOUTS,
});
const defaultJson = () => DockLayout.FromConfig(LAYOUTS, 'Default', REGISTRY).ToJSON();

test('names list the built-ins first, then the saved layouts', () =>
{
  const book = newBook();
  assert.deepEqual(book.Names().map((entry) => entry.name), Object.keys(LAYOUTS.layouts));
  assert.ok(book.Names().every((entry) => entry.isSaved === false));
  book.Save('Mine', defaultJson());
  const names = book.Names();
  assert.deepEqual(names.at(-1), { name: 'Mine', isSaved: true });
  assert.equal(book.IsBuiltIn('Mine'), false);
  assert.equal(book.IsSaved('Mine'), true);
  assert.equal(book.Has('Default'), true);
  assert.equal(book.Has('Nope'), false);
});

test('a saved layout is stored under its own version stamped key and loads back', () =>
{
  const storage = memoryStorage();
  const book = newBook(storage);
  const edited = DockLayout.FromConfig(LAYOUTS, 'Default', REGISTRY);
  edited.Move('items', { kind: 'zone', zone: 'right' });
  assert.equal(book.Save('Mine', edited.ToJSON()), 'saved');
  const stored = JSON.parse(storage.values.get(BOOK.savedKey));
  assert.equal(stored.version, BOOK.version);
  assert.deepEqual(stored.layouts.map((entry) => entry.name), ['Mine']);
  const loaded = newBook(storage).Load('Mine');
  assert.deepEqual(loaded.ToJSON(), edited.ToJSON());
  assert.equal(newBook(storage).Load('Nope'), null);
});

test('a built-in loads from its definition each time, and cannot be overwritten', () =>
{
  const book = newBook();
  const expected = DockLayout.FromConfig(LAYOUTS, 'Playtesting', REGISTRY).ToJSON();
  assert.deepEqual(book.Load('Playtesting').ToJSON(), expected);
  assert.equal(book.Save('Default', defaultJson()), 'builtin');
  assert.deepEqual(book.SavedNames(), []);
});

test('saving under a saved name replaces it, and the limit stops a new name only', () =>
{
  const book = newBook();
  for (let count = 0; count < BOOK.maxSavedLayouts; count += 1)
  {
    assert.equal(book.Save(`Layout ${count}`, defaultJson()), 'saved');
  }
  assert.equal(book.IsFull, true);
  assert.equal(book.Save('One too many', defaultJson()), 'full');
  assert.equal(book.SavedNames().length, BOOK.maxSavedLayouts);
  const changed = DockLayout.FromConfig(LAYOUTS, 'Wide gallery', REGISTRY).ToJSON();
  assert.equal(book.Save('Layout 3', changed), 'saved', 'a replace is allowed at the limit');
  assert.equal(book.SavedNames().length, BOOK.maxSavedLayouts);
  assert.deepEqual(book.Load('Layout 3').ToJSON().autoHide, changed.autoHide);
});

test('Delete removes a saved layout and Rename keeps its place', () =>
{
  const book = newBook();
  ['One', 'Two', 'Three'].forEach((name) => book.Save(name, defaultJson()));
  assert.equal(book.Delete('Two'), true);
  assert.equal(book.Delete('Two'), false);
  assert.equal(book.Delete('Default'), false);
  assert.deepEqual(book.SavedNames(), ['One', 'Three']);
  assert.equal(book.Rename('One', 'First'), true);
  assert.deepEqual(book.SavedNames(), ['First', 'Three']);
  assert.equal(book.Rename('First', 'Three'), true, 'renaming onto a saved name replaces it');
  assert.deepEqual(book.SavedNames(), ['Three']);
  assert.equal(book.Rename('Three', 'Default'), false);
  assert.equal(book.Rename('Ghost', 'Other'), false);
});

test('a stale saved layout is repaired the way the current layout is', () =>
{
  const stale = defaultJson();
  stale.nodes.T1.children = stale.nodes.T1.children.filter((id) => id !== 'effects');
  stale.nodes.T1.children.push('ghost');
  delete stale.nodes.T3;
  stale.zones.right = ['T3'];
  const book = newBook();
  book.Save('Old', stale);
  const repaired = book.Load('Old');
  const placed = Object.values(repaired.ToJSON().nodes)
    .flatMap((node) => node.kind === 'tabs' ? node.children : []);
  const shown = Object.keys(REGISTRY.panes).filter((id) => id !== 'items');
  assert.deepEqual(placed.sort(), shown.sort(), 'Items is closed in the Default, so it is not placed');
  assert.equal(placed.includes('ghost'), false);
});

test('a store with another version, or junk, reads as no saved layouts', () =>
{
  const wrongVersion = memoryStorage({
    [BOOK.savedKey]: JSON.stringify({
      version: 99,
      layouts: [{ name: 'A', layout: defaultJson() }],
    }),
  });
  assert.deepEqual(newBook(wrongVersion).SavedNames(), []);
  const junk = memoryStorage({ [BOOK.savedKey]: '{broken' });
  assert.deepEqual(newBook(junk).SavedNames(), []);
  assert.equal(newBook(junk).Save('Fresh', defaultJson()), 'saved');
  const mixed = memoryStorage({
    [BOOK.savedKey]: JSON.stringify({
      version: BOOK.version,
      layouts: [
        { name: 'Good', layout: defaultJson() },
        { name: 'Good', layout: defaultJson() },
        { name: '', layout: defaultJson() },
        { name: 'NoLayout' },
        null,
      ],
    }),
  });
  assert.deepEqual(newBook(mixed).SavedNames(), ['Good']);
});

test('the current name is remembered, and falls back to Default when it is gone', () =>
{
  const storage = memoryStorage();
  const book = newBook(storage);
  assert.equal(book.CurrentName, 'Default');
  book.SetCurrentName('Playtesting');
  assert.equal(newBook(storage).CurrentName, 'Playtesting');
  book.Save('Mine', defaultJson());
  book.SetCurrentName('Mine');
  assert.equal(book.CurrentName, 'Mine');
  book.Delete('Mine');
  assert.equal(book.CurrentName, 'Default');
});

test('the arrangement key ignores which tab is in front, and sees anything else', () =>
{
  const base = defaultJson();
  const otherTab = structuredClone(base);
  otherTab.nodes.T1.active = 'items';
  assert.equal(ArrangementKey(otherTab), ArrangementKey(base));
  const moved = DockLayout.FromJSON(base, REGISTRY);
  moved.Move('items', { kind: 'zone', zone: 'right' });
  assert.notEqual(ArrangementKey(moved.ToJSON()), ArrangementKey(base));
  const resized = structuredClone(base);
  resized.zoneSizes.left += 10;
  assert.notEqual(ArrangementKey(resized), ArrangementKey(base));
});


// A manager over a live layout, with dialogs that answer from queues.
function newManager(storage = memoryStorage())
{
  const book = newBook(storage);
  const live = { layout: book.Load('Default') };
  const answers = { names: [], confirms: [] };
  const asked = [];
  const notices = [];
  const applied = [];
  const manager = new DockLayoutManager({
    book,
    getLayout: () => live.layout,
    text: (key, tokens = {}) => [key, tokens.name, tokens.count].filter(Boolean).join(':'),
    dialogs: {
      askName: async (texts, initial) =>
      {
        asked.push({ texts, initial });
        return answers.names.shift() ?? null;
      },
      confirm: async (texts) =>
      {
        asked.push({ texts });
        return answers.confirms.shift() ?? false;
      },
    },
    notify: (message) => notices.push(message),
    onApplied: () => applied.push(manager.CurrentName),
  });
  manager.Start();
  return { manager, book, live, answers, asked, notices, applied, storage };
}

const stateOf = (manager) => manager.MenuState();
const currentOf = (manager) => stateOf(manager).layouts.find((entry) => entry.isCurrent);

test('the menu state lists every layout with one current, numbers 1 to 9, and the commands', () =>
{
  const { manager, book } = newManager();
  for (let count = 0; count < 6; count += 1)
  {
    book.Save(`Mine ${count}`, defaultJson());
  }
  const state = stateOf(manager);
  assert.equal(state.layouts.filter((entry) => entry.isCurrent).length, 1);
  assert.equal(currentOf(manager).name, 'Default');
  const numbers = state.layouts.map((entry) => entry.number);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, null, null]);
  assert.equal(state.canRename, false);
  assert.equal(state.canDelete, false);
  assert.equal(state.canReset, false);
});

test('applying a layout adopts it in place and remembers its name', () =>
{
  const { manager, live, applied, book } = newManager();
  const layout = live.layout;
  assert.equal(manager.Apply('Playtesting'), true);
  assert.equal(live.layout, layout, 'the same layout object is kept');
  assert.equal(layout.ZoneOf(layout.FindGroup('sandbox').id), 'bottom');
  assert.equal(book.CurrentName, 'Playtesting');
  assert.deepEqual(applied, ['Playtesting']);
  assert.equal(manager.Apply('Ghost'), false);
  assert.equal(manager.IsModified(), false);
});

test('Ctrl+Alt+N applies the Nth layout, and a number past the list does nothing', () =>
{
  const { manager, book } = newManager();
  book.Save('Mine', defaultJson());
  assert.equal(manager.ApplyNumber(4), true);
  assert.equal(manager.CurrentName, 'Playtesting');
  assert.equal(manager.ApplyNumber(6), true);
  assert.equal(manager.CurrentName, 'Mine');
  assert.equal(manager.ApplyNumber(7), false);
  assert.equal(manager.ApplyNumber(0), false);
  const press = (code, extra = {}) => DockLayoutShortcutNumber({
    ctrlKey: true,
    altKey: true,
    code,
    ...extra,
  });
  assert.equal(press('Digit1'), 1);
  assert.equal(press('Digit9'), 9);
  assert.equal(press('Digit0'), null);
  assert.equal(press('KeyS'), null);
  assert.equal(press('Digit1', { altKey: false }), null);
  assert.equal(press('Digit1', { ctrlKey: false }), null);
  assert.equal(press('Digit1', { ctrlKey: false, metaKey: true }), 1);
});

test('editing the arrangement marks the layout modified, a tab change does not', () =>
{
  const { manager, live } = newManager();
  live.layout.Activate('cards');
  assert.equal(manager.IsModified(), false);
  live.layout.Move('cards', { kind: 'zone', zone: 'right' });
  assert.equal(manager.IsModified(), true);
  assert.equal(currentOf(manager).isModified, true);
  assert.equal(stateOf(manager).canReset, true);
  manager.Reset();
  assert.equal(manager.IsModified(), false);
  assert.equal(live.layout.ZoneOf(live.layout.FindGroup('cards').id), 'center');
});

test('saving asks for a name, takes it as the current layout and clears the star', async () =>
{
  const { manager, live, answers, asked, book, applied } = newManager();
  live.layout.Move('items', { kind: 'zone', zone: 'right' });
  answers.names.push('  My layout  ');
  assert.equal(await manager.SaveCurrent(), true);
  assert.equal(asked[0].initial, '');
  assert.equal(asked[0].texts.heading, 'dock.layouts.save.heading');
  assert.deepEqual(book.SavedNames(), ['My layout']);
  assert.equal(manager.CurrentName, 'My layout');
  assert.equal(manager.IsModified(), false);
  assert.equal(applied.at(-1), 'My layout');
  live.layout.Move('items', { kind: 'zone', zone: 'center' });
  assert.equal(manager.IsModified(), true);
  answers.names.push(null);
  assert.equal(await manager.SaveCurrent(), false, 'cancel saves nothing');
  assert.equal(asked.at(-1).initial, 'My layout', 'the dialog starts on the current name');
});

test('a name collision asks to replace, and No keeps the old layout', async () =>
{
  const { manager, live, answers, asked, book } = newManager();
  answers.names.push('Mine');
  await manager.SaveCurrent();
  live.layout.Move('items', { kind: 'zone', zone: 'right' });
  const before = JSON.stringify(book.Load('Mine').ToJSON());
  answers.names.push('Mine');
  answers.confirms.push(false);
  assert.equal(await manager.SaveCurrent(), false);
  assert.equal(JSON.stringify(book.Load('Mine').ToJSON()), before);
  assert.match(asked.at(-1).texts.heading, /^dock\.layouts\.replace\.heading/);
  assert.equal(asked.at(-1).texts.note, 'dock.layouts.replace.note:Mine');
  answers.names.push('Mine');
  answers.confirms.push(true);
  assert.equal(await manager.SaveCurrent(), true);
  assert.notEqual(JSON.stringify(book.Load('Mine').ToJSON()), before);
});

test('a built-in name is refused and the saved layouts stop at the maximum', async () =>
{
  const { manager, answers, notices, book } = newManager();
  answers.names.push('Default');
  assert.equal(await manager.SaveCurrent(), false);
  assert.match(notices.at(-1), /builtinName:Default/);
  for (let count = 0; count < BOOK.maxSavedLayouts; count += 1)
  {
    answers.names.push(`Layout ${count}`);
    assert.equal(await manager.SaveCurrent(), true);
  }
  answers.names.push('One too many');
  assert.equal(await manager.SaveCurrent(), false);
  assert.match(notices.at(-1), new RegExp(`limit:${BOOK.maxSavedLayouts}`));
  assert.equal(book.SavedNames().length, BOOK.maxSavedLayouts);
});

test('rename and delete work on a saved layout only, and delete asks first', async () =>
{
  const { manager, answers, asked, book } = newManager();
  assert.equal(await manager.Rename(), false, 'a built-in cannot be renamed');
  assert.equal(await manager.Delete(), false, 'or deleted');
  answers.names.push('Mine');
  await manager.SaveCurrent();
  assert.equal(stateOf(manager).canRename, true);
  assert.equal(stateOf(manager).canDelete, true);
  answers.names.push('Renamed');
  assert.equal(await manager.Rename(), true);
  assert.deepEqual(book.SavedNames(), ['Renamed']);
  assert.equal(manager.CurrentName, 'Renamed');
  answers.names.push('Renamed');
  assert.equal(await manager.Rename(), false, 'the same name is no rename');
  answers.confirms.push(false);
  assert.equal(await manager.Delete(), false);
  assert.deepEqual(book.SavedNames(), ['Renamed']);
  assert.match(asked.at(-1).texts.heading, /^dock\.layouts\.delete\.heading/);
  answers.confirms.push(true);
  assert.equal(await manager.Delete(), true);
  assert.deepEqual(book.SavedNames(), []);
  assert.equal(manager.CurrentName, 'Default');
});

test('Reset all asks first, then goes back to Default', async () =>
{
  const { manager, live, answers } = newManager();
  manager.Apply('Playtesting');
  live.layout.Move('items', { kind: 'zone', zone: 'right' });
  answers.confirms.push(false);
  assert.equal(await manager.ResetAll(), false);
  assert.equal(manager.CurrentName, 'Playtesting');
  answers.confirms.push(true);
  assert.equal(await manager.ResetAll(), true);
  assert.equal(manager.CurrentName, 'Default');
  assert.equal(manager.IsModified(), false);
});

test('a stale saved layout is repaired when it is applied', () =>
{
  const { manager, live, book } = newManager();
  const stale = defaultJson();
  stale.nodes.T1.children.push('ghost');
  stale.nodes.T1.children = stale.nodes.T1.children.filter((id) => id !== 'play');
  book.Save('Old', stale);
  assert.equal(manager.Apply('Old'), true);
  assert.ok(live.layout.FindGroup('play'), 'a pane the save lacked is placed at home');
  assert.equal(live.layout.FindGroup('ghost'), null);
});

function failingStorage()
{
  const storage = memoryStorage();
  let isFailing = false;
  return {
    getItem: storage.getItem,
    setItem: (key, value) =>
    {
      if (isFailing)
      {
        throw new Error('quota');
      }
      storage.setItem(key, value);
    },
    fail: () => { isFailing = true; },
    values: storage.values,
  };
}

test('a storage failure is reported by Save, Rename and Delete and changes nothing', async () =>
{
  const storage = failingStorage();
  const { manager, answers, notices, book } = newManager(storage);
  answers.names.push('Mine');
  await manager.SaveCurrent();
  storage.fail();
  assert.equal(book.Save('Other', defaultJson()), 'failed');
  assert.deepEqual(book.SavedNames(), ['Mine']);
  assert.equal(book.Rename('Mine', 'Renamed'), false);
  assert.equal(book.Delete('Mine'), false);
  assert.deepEqual(book.SavedNames(), ['Mine']);
  answers.names.push('Other');
  assert.equal(await manager.SaveCurrent(), false);
  assert.match(notices.at(-1), /saveFailed/);
  assert.equal(manager.CurrentName, 'Mine', 'the name is unchanged');
  answers.names.push('Renamed');
  assert.equal(await manager.Rename(), false);
  assert.match(notices.at(-1), /saveFailed/);
  assert.equal(manager.CurrentName, 'Mine');
  answers.confirms.push(true);
  assert.equal(await manager.Delete(), false);
  assert.match(notices.at(-1), /saveFailed/);
  assert.deepEqual(book.SavedNames(), ['Mine']);
});

test('saving over a saved layout keeps its place in the list, so its number is stable', () =>
{
  const book = newBook();
  ['One', 'Two', 'Three'].forEach((name) => book.Save(name, defaultJson()));
  const changed = DockLayout.FromConfig(LAYOUTS, 'Wide gallery', REGISTRY).ToJSON();
  assert.equal(book.Save('One', changed), 'saved');
  assert.deepEqual(book.SavedNames(), ['One', 'Two', 'Three']);
  assert.equal(book.Save('Two', changed), 'saved');
  assert.deepEqual(book.SavedNames(), ['One', 'Two', 'Three']);
  assert.deepEqual(book.Load('Two').ToJSON().autoHide, changed.autoHide);
  const numbers = book.Names().map((entry) => entry.name);
  assert.equal(numbers.indexOf('One'), Object.keys(LAYOUTS.layouts).length);
});

const SHORTCUTS = readDockJson('../shortcuts.json');

test('the shortcut count has one source: the number of layouts that get a number', () =>
{
  assert.equal(SHORTCUTS.dockLayouts.codes, undefined, 'no second list of key codes');
  const asked = (code) => DockLayoutShortcutNumber({ ctrlKey: true, altKey: true, code });
  for (let number = 1; number <= BOOK.numberedShortcuts; number += 1)
  {
    assert.equal(asked(`Digit${number}`), number);
  }
  assert.equal(asked(`Digit${BOOK.numberedShortcuts + 1}`), null);
  assert.equal(asked('Digit0'), null);
  assert.equal(asked('Digit1x'), null);
  assert.equal(asked('Numpad1'), null);
});

function keyEvent(overrides = {})
{
  const event = {
    ctrlKey: true,
    altKey: true,
    code: 'Digit2',
    target: {},
    prevented: 0,
    preventDefault() { this.prevented += 1; },
    ...overrides,
  };
  return event;
}

function runShortcut(event, { applies = true, isText = false } = {})
{
  const applied = [];
  const handled = HandleDockLayoutShortcut(event, {
    isTextEntry: () => isText,
    apply: (number) =>
    {
      applied.push(number);
      return applies;
    },
  });
  return { handled, applied };
}

test('the layout shortcut applies a layout and stops the browser, and only then', () =>
{
  withKitDom(() =>
  {
    const event = keyEvent();
    assert.deepEqual(runShortcut(event), { handled: true, applied: [2] });
    assert.equal(event.prevented, 1);
    const unchanged = keyEvent();
    assert.deepEqual(runShortcut(unchanged, { applies: false }), { handled: false, applied: [2] });
    assert.equal(unchanged.prevented, 0, 'nothing applied, so the browser keeps the key');
    const other = keyEvent({ code: 'KeyS' });
    assert.deepEqual(runShortcut(other), { handled: false, applied: [] });
    assert.equal(other.prevented, 0);
  });
});

test('the layout shortcut leaves text fields alone', () =>
{
  withKitDom(() =>
  {
    const event = keyEvent();
    assert.deepEqual(runShortcut(event, { isText: true }), { handled: false, applied: [] });
    assert.equal(event.prevented, 0);
  });
});

test('the layout shortcut waits while a dialog or a modal is open', () =>
{
  withKitDom((dom) =>
  {
    const dialog = dom.document.createElement('dialog');
    dialog.setAttribute('open', '');
    dom.document.body.append(dialog);
    const event = keyEvent();
    assert.deepEqual(runShortcut(event), { handled: false, applied: [] });
    assert.equal(event.prevented, 0);
    dialog.remove();
    const modal = dom.document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    dom.document.body.append(modal);
    assert.deepEqual(runShortcut(keyEvent()), { handled: false, applied: [] });
    modal.remove();
    assert.equal(runShortcut(keyEvent()).handled, true);
  });
});
