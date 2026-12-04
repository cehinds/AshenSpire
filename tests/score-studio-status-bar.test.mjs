// The status bar is a chrome feature: its items are a JSON list, and each item names a provider
// that returns the text it shows. Empty items hide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  BuildStatusBar,
  RegisterStatusProvider,
} from '../tools/score-studio/studio/status/statusBar.js';
import statusTable from '../tools/score-studio/studio/status/statusBar.json' with { type: 'json' };
import featureTable from '../tools/score-studio/studio/features/features.json' with { type: 'json' };

const ITEMS = [
  { id: 'one', provider: 'testOne', labelKey: 'k.one' },
  { id: 'two', provider: 'testTwo', labelKey: 'k.two' },
];

const textOf = (key, tokens) => `${key}=${tokens?.value}`;

function itemElement(bar, id)
{
  return bar.element.children.find((child) => child.getAttribute('data-status') === id);
}

test('an item shows its label filled with what its provider returns', () =>
{
  withKitDom((dom) =>
  {
    RegisterStatusProvider('testOne', () => '42');
    RegisterStatusProvider('testTwo', () => '');
    const bar = BuildStatusBar({ document: dom.document, text: textOf, items: ITEMS });
    assert.equal(itemElement(bar, 'one').textContent, 'k.one=42');
  });
});

test('an item with no value is hidden until its provider has one', () =>
{
  withKitDom((dom) =>
  {
    let value = '';
    RegisterStatusProvider('testOne', () => '1');
    RegisterStatusProvider('testTwo', () => value);
    const bar = BuildStatusBar({ document: dom.document, text: textOf, items: ITEMS });
    assert.equal(itemElement(bar, 'two').hidden, true);
    value = '7';
    bar.Refresh();
    assert.equal(itemElement(bar, 'two').hidden, false);
    assert.equal(itemElement(bar, 'two').textContent, 'k.two=7');
  });
});

test('a provider that throws or is missing leaves its item empty, never breaks the bar', () =>
{
  withKitDom((dom) =>
  {
    RegisterStatusProvider('testOne', () =>
    {
      throw new Error('broken');
    });
    const bar = BuildStatusBar({
      document: dom.document,
      text: textOf,
      items: [...ITEMS, { id: 'three', provider: 'nobody', labelKey: 'k.three' }],
    });
    assert.doesNotThrow(() => bar.Refresh());
    assert.equal(itemElement(bar, 'one').hidden, true);
    assert.equal(itemElement(bar, 'three').hidden, true);
  });
});

test('the items come from JSON: zoom, problems, layout, draft', () =>
{
  assert.deepEqual(statusTable.items.map((item) => item.id), ['zoom', 'problems', 'layout', 'draft']);
  for (const item of statusTable.items)
  {
    assert.ok(item.provider && item.labelKey, item.id);
  }
});

test('every provider the JSON names has its own small module', () =>
{
  for (const item of statusTable.items)
  {
    const path = `tools/score-studio/studio/status/${item.provider}Status.js`;
    assert.ok(readFileSync(path, 'utf8').includes('export function Provide'), path);
  }
});

test('the status bar is a chrome feature in features.json, on by default, named by a factory', () =>
{
  const entry = featureTable.features.find((feature) => feature.id === 'statusBar');
  assert.deepEqual(entry.hosts, ['chrome']);
  assert.equal(entry.enabled, true);
  assert.equal(entry.content.chromeFactory, 'statusBar');
});
