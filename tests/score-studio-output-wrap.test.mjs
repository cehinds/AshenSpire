// The Output pane's Word wrap choice (hosted/outputWrap.js): it flips the list's wrap class and
// the button's pressed state, is kept in browser storage, and starts off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PaintWrap,
  ReadWrap,
  ToggleWrap,
} from '../tools/score-studio/studio/workspace/hosted/outputWrap.js';

const STUDIO_URL = '../tools/score-studio/';
const readJson = (path) => JSON.parse(
  readFileSync(fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)), 'utf8'),
);
const hosted = readJson('studio/workspace/config/hosted.json');
const words = readJson('studioText/workspaceHosted.json');
const { wrap, toggleOnClass } = hosted.output;

function fakeElement()
{
  const classNames = new Set();
  const attributes = new Map();
  return {
    classList: {
      toggle(name, force)
      {
        if (force)
        {
          classNames.add(name);
        }
        else
        {
          classNames.delete(name);
        }
      },
      contains: (name) => classNames.has(name),
    },
    setAttribute: (name, value) => attributes.set(name, value),
    getAttribute: (name) => attributes.get(name),
  };
}

function fakeStorage()
{
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('the wrap choice names its words, glyph and storage key', () =>
{
  assert.ok(words.output.wrap, 'button word');
  assert.ok(words.output.wrapTip, 'button tip');
  assert.ok(hosted.output.glyphs.wrap, 'button glyph');
  assert.ok(wrap.storageKey);
  assert.equal(wrap.default, false);
});

test('wrap starts off when nothing is kept', () =>
{
  assert.equal(ReadWrap(fakeStorage()), false);
  assert.equal(ReadWrap(undefined), false);
});

test('toggling flips the list class and the button state, and keeps the choice', () =>
{
  const storage = fakeStorage();
  const targets = {
    list: fakeElement(),
    button: fakeElement(),
  };
  let isOn = ReadWrap(storage);
  isOn = ToggleWrap(isOn, targets, storage);
  assert.equal(isOn, true);
  assert.ok(targets.list.classList.contains(wrap.onClass));
  assert.ok(targets.button.classList.contains(toggleOnClass));
  assert.equal(targets.button.getAttribute(wrap.pressedAttribute), 'true');
  assert.equal(ReadWrap(storage), true, 'a reload reads it back');
  isOn = ToggleWrap(isOn, targets, storage);
  assert.equal(isOn, false);
  assert.ok(!targets.list.classList.contains(wrap.onClass));
  assert.equal(ReadWrap(storage), false);
});

test('painting a kept choice on a fresh list turns the class on', () =>
{
  const targets = {
    list: fakeElement(),
    button: null,
  };
  PaintWrap(true, targets);
  assert.ok(targets.list.classList.contains(wrap.onClass));
});

test('a storage that throws leaves wrap at its default and still toggles', () =>
{
  const broken = {
    getItem()
    {
      throw new Error('blocked');
    },
    setItem()
    {
      throw new Error('blocked');
    },
  };
  assert.equal(ReadWrap(broken), false);
  const targets = {
    list: fakeElement(),
    button: fakeElement(),
  };
  assert.equal(ToggleWrap(false, targets, broken), true);
  assert.ok(targets.list.classList.contains(wrap.onClass));
});
