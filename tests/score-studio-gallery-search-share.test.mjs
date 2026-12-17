// With Cards showing All, its one search box also feeds the Items search, and the Items grid is
// drawn again, so a dedicated Items grid never keeps stale tiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ShareSearchWithItems } from '../tools/score-studio/studio/gallerySearchShare.js';

test('a query typed in the All view is copied to the Items search and the Items grid redraws', () =>
{
  const itemSearch = { value: '' };
  let redraws = 0;
  ShareSearchWithItems({ showsAll: true, itemSearch, query: 'bolt', renderItems: () => redraws += 1 });
  assert.equal(itemSearch.value, 'bolt');
  assert.equal(redraws, 1);
});

test('an unchanged query does not redraw, and a non-All view leaves the Items search alone', () =>
{
  const itemSearch = { value: 'bolt' };
  let redraws = 0;
  const renderItems = () => redraws += 1;
  ShareSearchWithItems({ showsAll: true, itemSearch, query: 'bolt', renderItems });
  assert.equal(redraws, 0);
  ShareSearchWithItems({ showsAll: false, itemSearch, query: 'staff', renderItems });
  assert.equal(itemSearch.value, 'bolt');
  assert.equal(redraws, 0);
  ShareSearchWithItems({ showsAll: true, itemSearch: null, query: 'staff', renderItems });
  assert.equal(redraws, 0);
});
