// The status bar is a chrome feature in the dock: its items are a JSON list, each item names a
// module whose Create returns the function that reads its text, and each item re-reads only when
// one of its events is announced. An item with no value is hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { withKitDom } from './helpers/dom.mjs';
import { Create } from '../tools/score-studio/studio/status/statusBar.js';
import { RegisterStudioModule } from '../tools/score-studio/studio/studioModuleRegistry.js';
import {
  EmitStudioEvent,
  OnStudioEvent,
  StudioEventNames,
} from '../tools/score-studio/studio/studioEvents.js';
import featureTable from '../tools/score-studio/studio/features/features.json' with { type: 'json' };
import manifest from '../tools/score-studio/studio/studioModules.json' with { type: 'json' };

const text = (key, tokens) => `${key}=${tokens?.value}`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(dom, items)
{
  const reads = { one: 0, two: 0 };
  const values = { one: '42', two: '' };
  for (const name of ['one', 'two'])
  {
    RegisterStudioModule(`item-${name}`, {
      Create: () => () =>
      {
        reads[name] += 1;
        return values[name];
      },
    });
  }
  const entry = {
    id: 'testStatus',
    content: {
      items: items ?? [
        { id: 'one', module: 'item-one', labelKey: 'k.one', events: ['zoom'] },
        { id: 'two', module: 'item-two', labelKey: 'k.two', events: ['layout'] },
      ],
    },
  };
  const bar = Create({
    entry,
    document: dom.document,
    text,
    onEvent: OnStudioEvent,
    events: StudioEventNames,
  });
  const item = (id) => bar.children.find((child) => child.getAttribute('data-status') === id);
  return { bar, reads, values, item };
}

test('each item shows its label filled with its value, and an empty one is hidden', () =>
{
  withKitDom((dom) =>
  {
    const { bar, item } = setup(dom);
    assert.equal(item('one').textContent, 'k.one=42');
    assert.equal(item('one').hidden, false);
    assert.equal(item('two').hidden, true);
    bar.Dispose();
  });
});

test('an item reads again only when one of its own events is announced', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { bar, reads, values, item } = setup(dom);
    assert.deepEqual(reads, { one: 1, two: 1 });
    values.one = '50';
    EmitStudioEvent(StudioEventNames.zoom);
    await tick();
    assert.deepEqual(reads, { one: 2, two: 1 });
    assert.equal(item('one').textContent, 'k.one=50');
    EmitStudioEvent(StudioEventNames.history);
    await tick();
    assert.deepEqual(reads, { one: 2, two: 1 });
    bar.Dispose();
  });
});

test('events in one burst read an item once', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { bar, reads } = setup(dom);
    EmitStudioEvent(StudioEventNames.zoom);
    EmitStudioEvent(StudioEventNames.zoom);
    EmitStudioEvent(StudioEventNames.zoom);
    await tick();
    assert.equal(reads.one, 2);
    bar.Dispose();
  });
});

test('an item whose value did not change is not touched', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { bar, item, values } = setup(dom);
    const element = item('two');
    const writes = [];
    let hidden = element.hidden;
    Object.defineProperty(element, 'hidden', {
      get: () => hidden,
      set: (value) =>
      {
        writes.push(value);
        hidden = value;
      },
    });
    EmitStudioEvent(StudioEventNames.layout);
    await tick();
    assert.deepEqual(writes, [], 'still empty, so hidden is not written again');
    values.two = 'x';
    EmitStudioEvent(StudioEventNames.layout);
    await tick();
    assert.deepEqual(writes, [false]);
    bar.Dispose();
  });
});

test('Dispose stops listening', async () =>
{
  await withKitDom(async (dom) =>
  {
    const { bar, reads } = setup(dom);
    bar.Dispose();
    EmitStudioEvent(StudioEventNames.zoom);
    await tick();
    assert.equal(reads.one, 1);
  });
});

test('a provider that throws, or an item with no module, is empty and hidden, never breaks the bar', () =>
{
  withKitDom((dom) =>
  {
    RegisterStudioModule('item-throws', {
      Create: () => () =>
      {
        throw new Error('broken');
      },
    });
    const { bar, item } = setup(dom, [
      { id: 'a', module: 'item-throws', labelKey: 'k.a', events: [] },
      { id: 'b', module: 'nobody', labelKey: 'k.b', events: [] },
    ]);
    assert.equal(item('a').hidden, true);
    assert.equal(item('b').hidden, true);
    bar.Dispose();
  });
});

test('the status bar feature: chrome host, needs the dock, items are modules in the manifest', () =>
{
  const entry = featureTable.features.find((feature) => feature.id === 'statusBar');
  assert.deepEqual(entry.hosts, ['chrome']);
  assert.equal(entry.requiresDock, true);
  assert.equal(entry.module, 'statusBar');
  assert.deepEqual(entry.content.items.map((item) => item.id), ['zoom', 'problems', 'layout', 'draft', 'project', 'spacer', 'branch']);
  for (const item of entry.content.items)
  {
    const module = manifest.modules.find((candidate) => candidate.id === item.module);
    if (item.kind === 'spacer')
    {
      continue;
    }
    assert.ok(module, item.id);
    const source = readFileSync(`tools/score-studio/studio/${module.path.slice(2)}`, 'utf8');
    assert.ok(source.includes('export function Create'), item.module);
    assert.ok(item.events.length > 0, 'an item says which events refresh it');
  }
});

test('the status bar branch is the last path segment of the current branch, read from the shared state', async () =>
{
  const { BranchName, Create } = await import('../tools/score-studio/studio/status/branchStatus.js');
  const { SetCurrentBranch } = await import('../tools/score-studio/studio/git/branchState.js');
  assert.equal(BranchName('feature/deployable-lists-overlay-workspace-745e8d'), 'deployable-lists-overlay-workspace-745e8d');
  assert.equal(BranchName('dev'), 'dev');
  assert.equal(BranchName(''), '');
  assert.equal(BranchName(undefined), '');
  const read = Create({});
  SetCurrentBranch('feature/x');
  assert.equal(read(), 'x');
  SetCurrentBranch('');
  assert.equal(read(), '', 'no branch known: nothing shown');
});

test('the topbar branch button keeps room for its name beside the other controls', () =>
{
  const css = readFileSync(
    new URL('../tools/score-studio/studio/theme/chrome.css', import.meta.url),
    'utf8',
  );
  const rule = css.match(/\.studio-topbar-right \.vs-split-main\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /min-width:\s*\d+px/, 'it cannot shrink to its glyph');
  assert.match(rule, /text-overflow:\s*ellipsis/);
});
