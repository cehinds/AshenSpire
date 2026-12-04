// The Window menu's Layouts list and the Ctrl+Alt+digit shortcut on a small fake Studio page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeMedia,
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import { ApplyDockLayoutNumber } from '../tools/score-studio/studio/dock/dockWorkspace.js';

const radios = (host) => host.querySelectorAll('.dockws-layout-item');
const commands = (host) => host.querySelectorAll('.dockws-layout-command');
const checkedName = (host) => radios(host)
  .find((item) => item.getAttribute('aria-checked') === 'true')
  ?.getAttribute('data-dock-layout');

test('the Layouts list shows each built-in as a radio with the current one checked', () =>
{
  withKitDom((dom) =>
  {
    const { layoutsHost } = fakeStudioPage(dom);
    startWorkspace(memoryStorage());
    assert.equal(layoutsHost.hidden, false);
    assert.deepEqual(
      radios(layoutsHost).map((item) => item.getAttribute('data-dock-layout')),
      ['Default', 'Card editing', 'Wide gallery', 'Playtesting', 'Deploy & test'],
    );
    assert.equal(checkedName(layoutsHost), 'Default');
    assert.ok(radios(layoutsHost).every((item) => item.getAttribute('role') === 'menuitemradio'));
    assert.equal(radios(layoutsHost)[2].title, 'dock.layouts.shortcutHint');
  });
});

test('the commands follow the state: only Save and Reset all are open on a plain built-in', () =>
{
  withKitDom((dom) =>
  {
    const { layoutsHost } = fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const open = () => commands(layoutsHost)
      .filter((item) => !item.disabled)
      .map((item) => item.getAttribute('data-dock-layout-command'));
    assert.deepEqual(open(), ['save', 'resetAll']);
    started.actions.MovePane('items', { kind: 'zone', zone: 'right' });
    assert.deepEqual(open(), ['save', 'reset', 'resetAll']);
    const reset = commands(layoutsHost)
      .find((item) => item.getAttribute('data-dock-layout-command') === 'reset');
    reset.click();
    assert.deepEqual(open(), ['save', 'resetAll']);
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('items').id), 'center');
  });
});

test('a click applies the layout, redraws it and checks it', () =>
{
  withKitDom((dom) =>
  {
    const { layoutsHost } = fakeStudioPage(dom);
    const storage = memoryStorage();
    const started = startWorkspace(storage);
    const playtesting = radios(layoutsHost)
      .find((item) => item.getAttribute('data-dock-layout') === 'Playtesting');
    playtesting.click();
    assert.equal(checkedName(layoutsHost), 'Playtesting');
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('sandbox').id), 'bottom');
    const bottom = started.renderer.ZoneElement('bottom');
    assert.equal(bottom.classList.contains('dockws-hidden'), false);
    assert.equal(bottom.classList.contains('is-autohide'), false);
    assert.ok(bottom.querySelector('[data-pane="sandbox"]'));
  });
});

test('the current layout shows a star once the arrangement changes, until reset', () =>
{
  withKitDom((dom) =>
  {
    const { layoutsHost } = fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const label = () => radios(layoutsHost)[0].textContent;
    assert.equal(label(), 'Default');
    started.actions.MovePane('items', { kind: 'zone', zone: 'right' });
    assert.equal(label(), 'dock.layouts.modifiedName');
    started.actions.Activate('cards');
    started.layoutManager.Reset();
    assert.equal(label(), 'Default');
  });
});

test('Ctrl+Alt+N applies the Nth layout while the dock is on, and nothing when it is off', () =>
{
  withKitDom((dom) =>
  {
    const media = fakeMedia();
    const { layoutsHost } = fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage(), media);
    assert.equal(ApplyDockLayoutNumber(3), true);
    assert.equal(checkedName(layoutsHost), 'Wide gallery');
    assert.equal(started.layout.autoHide.left, true);
    assert.equal(ApplyDockLayoutNumber(9), false);
    media.setNarrow(true);
    assert.equal(ApplyDockLayoutNumber(1), false);
    assert.equal(layoutsHost.hidden, true);
    assert.equal(radios(layoutsHost).length, 0);
    media.setNarrow(false);
    assert.equal(checkedName(layoutsHost), 'Wide gallery', 'the choice is remembered');
  });
});

test('the remembered layout and its working copy come back after a restart', () =>
{
  withKitDom((dom) =>
  {
    const { layoutsHost } = fakeStudioPage(dom);
    const storage = memoryStorage();
    const first = startWorkspace(storage);
    first.layoutManager.Apply('Playtesting');
    first.actions.MovePane('items', { kind: 'zone', zone: 'right' });
    const again = startWorkspace(storage);
    assert.equal(checkedName(layoutsHost), 'Playtesting');
    assert.equal(radios(layoutsHost)[3].textContent, 'dock.layouts.modifiedName');
    assert.equal(again.layout.ZoneOf(again.layout.FindGroup('items').id), 'right');
  });
});

test('applying a layout starts every shown document and keeps the centre tab in front', () =>
{
  withKitDom((dom) =>
  {
    const { tabClicks } = fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    tabClicks.length = 0;
    started.layoutManager.Apply('Deploy & test');
    assert.ok(tabClicks.includes('play'));
    assert.equal(tabClicks.at(-1), 'cards');
    tabClicks.length = 0;
    started.layoutManager.Apply('Playtesting');
    assert.ok(tabClicks.includes('sandbox'));
    assert.equal(tabClicks.at(-1), 'play');
  });
});
