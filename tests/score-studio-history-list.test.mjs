// The History pane's list: one button for each state, the current one marked, a click asking for
// the steps that reach it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { BuildHistoryList } from '../tools/score-studio/studio/history/historyList.js';

const text = (key, tokens) => tokens?.areas ? `${key}:${tokens.areas}` : key;
const entries = [
  { index: 0, kind: 'past', areas: [] },
  { index: 1, kind: 'past', areas: ['cards', 'items'] },
  { index: 2, kind: 'current', areas: ['scoring', 'baselineRanks'] },
  { index: 3, kind: 'future', areas: ['mystery'] },
];

test('each entry is a button named from what changed; shared names are said once', () =>
{
  withKitDom((dom) =>
  {
    const list = BuildHistoryList({ document: dom.document, text, entries, onPick: () => {} });
    const labels = list.children.map((row) => row.textContent);
    assert.deepEqual(labels, [
      'history.opened',
      'history.edited:history.areas.cards, history.areas.items',
      'history.edited:history.areas.scoring',
      'history.edited:history.other',
    ]);
  });
});

test('the current entry is marked and future entries are marked as redo', () =>
{
  withKitDom((dom) =>
  {
    const list = BuildHistoryList({ document: dom.document, text, entries, onPick: () => {} });
    assert.ok(list.children[2].classList.contains('is-current'));
    assert.ok(list.children[3].classList.contains('is-future'));
    assert.equal(list.children[2].getAttribute('aria-current'), 'true');
    assert.equal(list.children[0].classList.contains('is-current'), false);
  });
});

test('clicking an entry reports its index', () =>
{
  withKitDom((dom) =>
  {
    const picked = [];
    const list = BuildHistoryList({
      document: dom.document,
      text,
      entries,
      onPick: (index) => picked.push(index),
    });
    list.children[1].click();
    list.children[3].click();
    assert.deepEqual(picked, [1, 3]);
  });
});
