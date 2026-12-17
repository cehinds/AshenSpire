// The status bar's item kinds: a spacer pushes the next item to the right edge, a value can pick
// its own words and tone (no problems reads as a tick), and the layout item shows the star.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { Create } from '../tools/score-studio/studio/status/statusBar.js';
import { Create as CreateLayoutStatus } from '../tools/score-studio/studio/status/layoutStatus.js';
import { RegisterStudioModule } from '../tools/score-studio/studio/studioModuleRegistry.js';
import {
  OnStudioEvent,
  StudioEventNames,
} from '../tools/score-studio/studio/studioEvents.js';

globalThis.location ??= { hostname: 'localhost', search: '' };
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const { Create: CreateDraftStatus } = await import(
  '../tools/score-studio/studio/status/draftStatus.js'
);
const { StudioUi } = await import('../tools/score-studio/studio/studioState.js');

const text = (key, tokens) => `${key}=${tokens?.value}`;

function barWith(dom, items)
{
  return Create({
    entry: { id: 'testStatus', content: { items } },
    document: dom.document,
    text,
    onEvent: OnStudioEvent,
    events: StudioEventNames,
  });
}

const statusOf = (bar, id) => bar.children.find((child) => child.getAttribute('data-status') === id);

test('a spacer item has no module and is never hidden', () =>
{
  withKitDom((dom) =>
  {
    const bar = barWith(dom, [{ id: 'gap', kind: 'spacer' }]);
    assert.ok(statusOf(bar, 'gap').className.includes('status-grow'));
    assert.equal(statusOf(bar, 'gap').hidden, false);
    bar.Dispose();
  });
});

test('a value can pick its own words and tone', () =>
{
  RegisterStudioModule('item-count', { Create: () => () => '0' });
  withKitDom((dom) =>
  {
    const bar = barWith(dom, [
      {
        id: 'count',
        module: 'item-count',
        labelKey: 'k.some',
        labelKeysByValue: { 0: 'k.none' },
        tone: 'warn',
        toneByValue: { 0: 'ok' },
        events: [],
      },
    ]);
    assert.equal(statusOf(bar, 'count').textContent, 'k.none=0');
    assert.equal(statusOf(bar, 'count').getAttribute('data-tone'), 'ok');
    bar.Dispose();
  });
});

function draftReader(pill, hasUnsaved)
{
  StudioUi.projectUi = { HasUnsaved: () => hasUnsaved };
  const document = { getElementById: () => pill };
  return CreateDraftStatus({
    document,
    options: { pillId: 'pill' },
    text: (key) => key,
  });
}

const savedPill = { textContent: 'Saved', classList: { contains: () => false } };
const dirtyPill = { textContent: 'Draft', classList: { contains: () => true } };

test('the draft item says unsaved when the title shows the star, as the pill says saved', () =>
{
  assert.equal(draftReader(savedPill, true)(), 'menus.draftStatus.unsaved');
  assert.equal(draftReader(savedPill, false)(), 'Saved');
  assert.equal(draftReader(dirtyPill, true)(), 'Draft');
  assert.equal(draftReader(dirtyPill, false)(), 'Draft');
  StudioUi.projectSession = { IsDefault: () => false };
  assert.equal(draftReader(dirtyPill, false)(), savedPill.textContent);
  assert.equal(draftReader(dirtyPill, true)(), draftReader(savedPill, true)());
  delete StudioUi.projectSession;
  delete StudioUi.projectUi;
});

test('the layout item is empty while the dock is off', () =>
{
  const read = CreateLayoutStatus({ text: (key, tokens) => `${tokens.name} *` });
  assert.equal(read(), '');
});
