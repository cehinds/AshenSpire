import test from 'node:test';
import assert from 'node:assert/strict';
import { ChooseFrontGallery } from '../tools/score-studio/studio/galleryRowFront.js';

const KEYS = ['cards', 'items'];

test('the active Studio tab wins when its gallery is shown', () =>
{
  const front = ChooseFrontGallery({
    keys: KEYS,
    shownKeys: ['cards', 'items'],
    activeTabKey: 'items',
    lastFocusedKey: 'cards',
  });
  assert.equal(front, 'items');
});

test('without a gallery tab active, the last focused shown gallery wins', () =>
{
  const front = ChooseFrontGallery({
    keys: KEYS,
    shownKeys: ['cards', 'items'],
    activeTabKey: 'effects',
    lastFocusedKey: 'items',
  });
  assert.equal(front, 'items');
});

test('a gallery that is not shown is never chosen; the first shown one is the fallback', () =>
{
  assert.equal(ChooseFrontGallery({
    keys: KEYS,
    shownKeys: ['cards'],
    activeTabKey: 'items',
    lastFocusedKey: 'items',
  }), 'cards');
  assert.equal(ChooseFrontGallery({
    keys: KEYS,
    shownKeys: ['items', 'cards'],
    activeTabKey: null,
    lastFocusedKey: null,
  }), 'cards');
});

test('no gallery shown gives null', () =>
{
  assert.equal(ChooseFrontGallery({
    keys: KEYS,
    shownKeys: [],
    activeTabKey: 'cards',
    lastFocusedKey: 'cards',
  }), null);
});
