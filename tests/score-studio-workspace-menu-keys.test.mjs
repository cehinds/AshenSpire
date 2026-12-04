// The open menu's keyboard: arrows move between entries, Enter runs the focused one, Tab closes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MenuKey } from '../tools/score-studio/studio/workspace/kit/menuKeys.js';

function fakeItem(name, log)
{
  return {
    name,
    focus() { globalThis.document.activeElement = this; },
    click() { log.push(`click ${name}`); },
  };
}

function fakeMenu(items)
{
  return {
    items,
    querySelectorAll: () => items,
    contains: (node) => items.includes(node),
  };
}

function press(key, menu, log)
{
  const event = { key, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  const used = MenuKey(event, menu, () => log.push('close'));
  return { used, prevented: event.defaultPrevented };
}

test('arrows move focus between entries and Enter runs the focused one', () =>
{
  const log = [];
  const menu = fakeMenu([fakeItem('a', log), fakeItem('b', log), fakeItem('c', log)]);
  globalThis.document = { activeElement: null };
  assert.equal(press('ArrowDown', menu, log).prevented, true);
  assert.equal(document.activeElement.name, 'a');
  press('ArrowDown', menu, log);
  assert.equal(document.activeElement.name, 'b');
  press('End', menu, log);
  assert.equal(document.activeElement.name, 'c');
  press('ArrowUp', menu, log);
  assert.equal(document.activeElement.name, 'b');
  press('Enter', menu, log);
  assert.deepEqual(log, ['click b']);
  delete globalThis.document;
});

test('Tab closes the menu and other keys are left alone', () =>
{
  const log = [];
  const menu = fakeMenu([fakeItem('a', log)]);
  globalThis.document = { activeElement: null };
  assert.equal(press('Tab', menu, log).used, true);
  assert.deepEqual(log, ['close']);
  assert.equal(press('x', menu, log).used, false);
  delete globalThis.document;
});
