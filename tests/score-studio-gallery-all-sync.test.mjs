import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GalleriesToRedraw,
  GalleriesToReset,
  RestoredItemSearch,
} from '../tools/score-studio/studio/galleryAllSync.js';

test('the All view redraws Cards and Items; a single content redraws only its own', () =>
{
  assert.deepEqual(
    GalleriesToRedraw({ showsAll: true, ownGallery: 'cards' }),
    ['cards', 'items'],
  );
  assert.deepEqual(
    GalleriesToRedraw({ showsAll: false, ownGallery: 'items' }),
    ['items'],
  );
});

test('Clear all on All resets the Cards and the Items filters, each once', () =>
{
  assert.deepEqual(
    GalleriesToReset({ showsAll: true, ownGallery: 'cards' }),
    ['cards', 'items'],
  );
  assert.deepEqual(
    GalleriesToReset({ showsAll: false, ownGallery: 'cards' }),
    ['cards'],
  );
});

test('restoring the All view restores the mirrored Items search from the Cards search', () =>
{
  assert.equal(
    RestoredItemSearch({ showsAll: true, cardSearch: 'arcane', itemSearch: '' }),
    'arcane',
  );
  assert.equal(
    RestoredItemSearch({ showsAll: true, cardSearch: 'arcane', itemSearch: 'arcane' }),
    null,
  );
  assert.equal(
    RestoredItemSearch({ showsAll: false, cardSearch: 'arcane', itemSearch: '' }),
    null,
  );
});
