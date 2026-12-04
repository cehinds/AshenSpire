// The dock workspace's actions on a small fake Studio page: the auto hide flyout, floating
// windows, drops, the dock menu's actions and the Window menu's Panes list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeMedia,
  fakeStudioPage,
  legacyStorage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';

const zoneElement = (started, zone) => started.renderer.ZoneElement(zone);
function startWith(dom)
{
  const page = fakeStudioPage(dom);
  return {
    ...page,
    started: startWorkspace(legacyStorage()),
  };
}

test('an edge tab slides its pane out and the same tab slides it back', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.layout.SetAutoHide('left', true);
    started.actions.Activate('deploy');
    assert.equal(started.flyout.IsOpen, false);
    const edgeTab = () => started.renderer.EdgeElement('left').querySelector('.dockws-edge-tab');
    edgeTab().click();
    assert.deepEqual([started.flyout.Zone, started.flyout.PaneId], ['left', 'deploy']);
    assert.equal(zoneElement(started, 'left').classList.contains('is-flyout'), true);
    assert.equal(edgeTab().classList.contains('is-active'), true);
    assert.equal(started.layout.autoHide.left, true, 'the zone stays auto hidden');
    edgeTab().click();
    assert.equal(started.flyout.IsOpen, false);
    assert.equal(zoneElement(started, 'left').classList.contains('is-flyout'), false);
  });
});

test('Escape closes the flyout, and pinning closes it and re-pins the zone', () =>
{
  withKitDom((dom, win) =>
  {
    const { started } = startWith(dom);
    started.layout.SetAutoHide('left', true);
    started.actions.EdgeClick('left', 'deploy');
    assert.equal(started.flyout.IsOpen, true);
    win.press('Enter');
    assert.equal(started.flyout.IsOpen, true, 'other keys leave it open');
    win.press('Escape');
    assert.equal(started.flyout.IsOpen, false);
    assert.equal(zoneElement(started, 'left').classList.contains('is-flyout'), false);
    started.actions.EdgeClick('left', 'deploy');
    started.actions.TogglePin('deploy');
    assert.equal(started.flyout.IsOpen, false, 'pinning closes the flyout');
    assert.equal(started.layout.autoHide.left, false, 'and re-pins the zone');
  });
});

test('Studio code that moves the layout closes a flyout that no longer fits', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.layout.SetAutoHide('left', true);
    started.actions.EdgeClick('left', 'deploy');
    started.actions.MovePane('deploy', { kind: 'zone', zone: 'right' });
    assert.equal(started.flyout.IsOpen, false);
  });
});

test('floating a pane draws a window with its title, eight handles and a close button', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.actions.RunMenuAction('float', { paneId: 'deploy' });
    const floatId = started.layout.FindGroup('deploy').id;
    assert.equal(started.layout.ZoneOf(floatId), 'float');
    const windowElement = started.renderer.Root.querySelector('.dockws-float');
    assert.equal(windowElement.getAttribute('data-node'), floatId);
    const titleText = windowElement.querySelector('.dockws-float-title-text');
    assert.equal(titleText.textContent, 'dock.panes.deploy');
    const title = windowElement.querySelector('.dockws-float-title');
    assert.equal(title.getAttribute('data-pane'), 'deploy');
    assert.equal(windowElement.querySelectorAll('.dockws-float-handle').length, 8);
    const floatBody = windowElement.querySelector('.dockws-float-body');
    assert.equal(started.panes.get('deploy').Element.parentNode.parentNode, floatBody.children[0]);
    started.renderer.Render();
    assert.equal(started.renderer.Root.querySelector('.dockws-float'), windowElement, 'drawn once');
    assert.ok(started.layout.floats[floatId].width > 0);
  });
});

test('the float close button hides its panes and Show brings them back to a float', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.actions.RunMenuAction('float', { paneId: 'deploy' });
    started.renderer.Root.querySelector('.dockws-float-close').click();
    assert.equal(started.layout.IsHidden('deploy'), true);
    assert.equal(started.renderer.Root.querySelector('.dockws-float'), null);
    started.actions.Reveal('deploy');
    assert.equal(started.layout.IsHidden('deploy'), false);
  });
});

test('double click floats a docked pane and docks it back where it was', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    const groupBefore = started.layout.FindGroup('items').id;
    started.actions.ToggleFloat('items');
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('items').id), 'float');
    started.actions.ToggleFloat('items');
    assert.equal(started.layout.FindGroup('items').id, groupBefore);
    started.actions.RunMenuAction('dockRight', { paneId: 'items' });
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('items').id), 'right');
    started.actions.ToggleFloat('items');
    started.actions.ToggleFloat('items');
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('items').id), 'right');
  });
});

test('a pane that floated from a vanished group docks back to its zone or its home', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.actions.ToggleFloat('deploy');
    started.layout.Hide('items');
    started.actions.ToggleFloat('deploy');
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('deploy').id), 'left');
  });
});

test('every menu action runs: moves, auto hide and close', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    const zoneOf = (paneId) => started.layout.ZoneOf(started.layout.FindGroup(paneId).id);
    started.actions.RunMenuAction('dockBottom', { paneId: 'items' });
    assert.equal(zoneOf('items'), 'bottom');
    started.actions.RunMenuAction('dockLeft', { paneId: 'items' });
    assert.equal(zoneOf('items'), 'left');
    started.actions.RunMenuAction('documentTab', { paneId: 'items' });
    assert.equal(started.layout.FindGroup('items').id, 'T1');
    started.actions.RunMenuAction('autoHide', { paneId: 'deploy' });
    assert.equal(started.layout.autoHide.left, true);
    started.actions.RunMenuAction('autoHide', { paneId: 'cards' });
    assert.equal(started.layout.autoHide.left, true, 'a pane in the centre has no zone to hide');
    started.actions.RunMenuAction('close', { paneId: 'deploy' });
    assert.equal(started.layout.IsHidden('deploy'), true);
  });
});

test('a drop puts a dragged window\'s panes together and presses the Studio tab', () =>
{
  withKitDom((dom) =>
  {
    const { started, tabClicks } = startWith(dom);
    started.actions.MovePane('items', { kind: 'float', rect: { left: 10, top: 10 } });
    const floatId = started.layout.FindGroup('items').id;
    started.actions.MovePane('play', { kind: 'tab', node: floatId });
    started.actions.Drop(
      { paneIds: ['items', 'play'], floatId },
      { kind: 'zone', zone: 'right' },
    );
    assert.equal(started.layout.FindGroup('items'), started.layout.FindGroup('play'));
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup('items').id), 'right');
    assert.equal(started.layout.FindGroup('items').active, 'items');
    assert.equal(tabClicks.at(-1), 'items');
    assert.deepEqual(Object.keys(started.layout.floats), []);
  });
});

test('the Window menu Panes list shows every pane, ticks the shown ones and toggles them', () =>
{
  withKitDom((dom) =>
  {
    const media = fakeMedia();
    const page = fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage(), media);
    const items = () => page.windowHost.querySelectorAll('.dockws-window-item');
    assert.equal(page.windowHost.hidden, false);
    assert.equal(items().length, started.panes.size);
    assert.ok(items().every((item) => item.getAttribute('aria-checked') === 'true'));
    assert.ok(items().every((item) => item.getAttribute('data-check') === 'dock.glyphs.check'),
      'the tick comes from the text file through data-check');
    const deployItem = items().find((item) => item.getAttribute('data-dock-pane') === 'deploy');
    deployItem.click();
    assert.equal(started.layout.IsHidden('deploy'), true);
    assert.equal(deployItem.getAttribute('aria-checked'), 'false');
    assert.equal(deployItem.classList.contains('is-checked'), false);
    deployItem.click();
    assert.equal(started.layout.IsHidden('deploy'), false);
    assert.equal(deployItem.getAttribute('aria-checked'), 'true');
    started.actions.Close('items');
    const itemsItem = items().find((item) => item.getAttribute('data-dock-pane') === 'items');
    assert.equal(itemsItem.getAttribute('aria-checked'), 'false');
    media.setNarrow(true);
    assert.equal(page.windowHost.hidden, true);
    assert.equal(items().length, 0);
    media.setNarrow(false);
    assert.equal(items().length, started.panes.size);
  });
});

test('showing a closed document pane presses its Studio tab so its content starts', () =>
{
  withKitDom((dom) =>
  {
    const { started, tabClicks } = startWith(dom);
    started.actions.Close('effects');
    started.actions.Reveal('effects');
    assert.equal(started.layout.IsHidden('effects'), false);
    assert.equal(tabClicks.at(-1), 'effects');
  });
});

const ROOT_BOX = {
  left: 0,
  top: 0,
  width: 1000,
  height: 700,
};
const SMALL_BOX = {
  left: 0,
  top: 0,
  width: 500,
  height: 400,
};

test('a smaller window draws floats on screen but keeps the saved wide positions', () =>
{
  withKitDom((dom) =>
  {
    const media = fakeMedia();
    fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage(), media);
    started.renderer.Root.box = ROOT_BOX;
    started.actions.MovePane('items', {
      kind: 'float',
      rect: {
        left: 900,
        top: 600,
        width: 400,
        height: 300,
      },
    });
    const floatId = started.layout.FindGroup('items').id;
    const drawnLeft = () => started.renderer.Root.querySelector('.dockws-float').style.left;
    started.renderer.Root.box = SMALL_BOX;
    dom.window.dispatchEvent(new dom.Event('resize'));
    const shown = started.renderer.FloatRect(floatId);
    assert.ok(shown.left <= SMALL_BOX.width - 80, `drawn left ${shown.left} stays on screen`);
    assert.equal(drawnLeft(), `${shown.left}px`, 'the window was redrawn');
    assert.equal(started.layout.floats[floatId].left, 900, 'the saved rect is kept');
    started.renderer.Root.box = ROOT_BOX;
    dom.window.dispatchEvent(new dom.Event('resize'));
    assert.equal(drawnLeft(), '900px', 'and comes back when the window grows');
    media.setNarrow(true);
    assert.equal((dom.window.listeners.get('resize') ?? []).length, 0);
  });
});

test('a workspace with no size draws floats where they were saved', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage());
    started.renderer.Root.box = ROOT_BOX;
    started.actions.MovePane('items', {
      kind: 'float',
      rect: {
        left: 700,
        top: 500,
        width: 400,
        height: 300,
      },
    });
    const floatId = started.layout.FindGroup('items').id;
    started.renderer.Root.box = {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
    dom.window.dispatchEvent(new dom.Event('resize'));
    assert.deepEqual(started.renderer.FloatRect(floatId), started.layout.floats[floatId]);
    assert.equal(started.layout.floats[floatId].left, 700);
  });
});

test('a float window drag starts from the clamped rect, not the saved one', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage());
    started.renderer.Root.box = ROOT_BOX;
    started.actions.MovePane('items', {
      kind: 'float',
      rect: {
        left: 100,
        top: 100,
        width: 400,
        height: 300,
      },
    });
    const floatId = started.layout.FindGroup('items').id;
    started.layout.floats[floatId].left = 5000;
    started.renderer.Render();
    const clamped = started.renderer.FloatRect(floatId).left;
    assert.ok(clamped < 1000);
    const title = started.renderer.Root.querySelector('.dockws-float-title');
    const press = (type, x, y, target = dom.window) => target.dispatchEvent(
      new dom.Event(type, { bubbles: true, clientX: x, clientY: y, button: 0 }),
    );
    press('pointerdown', 500, 50, title);
    press('pointermove', 490, 50);
    press('pointermove', 400, 50);
    press('pointerup', 400, 50);
    assert.equal(started.layout.floats[floatId].left, clamped - 100);
  });
});

test('Studio opening the tab of a closed pane shows the pane again', () =>
{
  withKitDom((dom, win) =>
  {
    let notify = null;
    win.MutationObserver = class
    {
      constructor(callback) { notify = callback; }
      observe() {}
      disconnect() {}
    };
    globalThis.MutationObserver = win.MutationObserver;
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.Close('sandbox');
    assert.equal(started.layout.IsHidden('sandbox'), true);
    dom.document.querySelector('.studio-tab[data-tab="cards"]').classList.remove('is-active');
    dom.document.querySelector('.studio-tab[data-tab="sandbox"]').classList.add('is-active');
    notify();
    assert.equal(started.layout.IsHidden('sandbox'), false);
    assert.equal(started.layout.FindGroup('sandbox').active, 'sandbox');
  });
});

function openFlyout(dom)
{
  fakeStudioPage(dom);
  const started = startWorkspace(legacyStorage());
  started.layout.SetAutoHide('left', true);
  started.actions.EdgeClick('left', 'deploy');
  return started;
}

test('the flyout ignores Escape that was handled, or that belongs to an open dialog', () =>
{
  withKitDom((dom, win) =>
  {
    const started = openFlyout(dom);
    win.press('Escape', { defaultPrevented: true });
    assert.equal(started.flyout.IsOpen, true, 'a handled Escape leaves it open');
    const dialog = dom.document.createElement('dialog');
    dialog.setAttribute('open', '');
    dom.document.body.append(dialog);
    win.press('Escape');
    assert.equal(started.flyout.IsOpen, true, 'an open dialog keeps it open');
    dialog.remove();
    const modal = dom.document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    dom.document.body.append(modal);
    win.press('Escape');
    assert.equal(started.flyout.IsOpen, true, 'an aria-modal element keeps it open');
    modal.remove();
    win.press('Escape');
    assert.equal(started.flyout.IsOpen, false);
  });
});

test('closing the shown document tab presses the Studio tab of the one shown next', () =>
{
  withKitDom((dom) =>
  {
    const { started, tabClicks } = startWith(dom);
    started.actions.Activate('sandbox');
    started.actions.Close('sandbox');
    const shown = started.layout.FindGroup('effects').active;
    assert.equal(shown, 'effects');
    assert.equal(tabClicks.at(-1), shown);
  });
});

test('moving the shown tab out of a group starts the neighbour that takes its place', () =>
{
  withKitDom((dom) =>
  {
    const { started, tabClicks } = startWith(dom);
    started.actions.Activate('sandbox');
    tabClicks.length = 0;
    started.actions.MovePane('sandbox', { kind: 'float', rect: { left: 10, top: 10 } });
    const shown = started.layout.FindGroup('effects').active;
    assert.equal(shown, 'effects');
    assert.ok(tabClicks.includes('effects'));
    assert.equal(tabClicks.at(-1), 'sandbox');
  });
});

test('closing a window with a split of groups closes every pane in it', () =>
{
  withKitDom((dom) =>
  {
    const { started } = startWith(dom);
    started.actions.MovePane('effects', { kind: 'float', rect: { left: 10, top: 10 } });
    const group = started.layout.FindGroup('effects');
    started.actions.MovePane('sandbox', { kind: 'split', node: group.id, side: 'right' });
    const floatId = Object.keys(started.layout.floats)[0];
    started.actions.CloseFloat(floatId);
    assert.equal(started.layout.IsHidden('effects'), true);
    assert.equal(started.layout.IsHidden('sandbox'), true);
    assert.deepEqual(Object.keys(started.layout.floats), []);
  });
});

test('opening an auto-hidden document from its edge tab starts its Studio tab', () =>
{
  withKitDom((dom) =>
  {
    const { started, tabClicks } = startWith(dom);
    started.actions.MovePane('effects', { kind: 'zone', zone: 'left' });
    started.layout.SetAutoHide('left', true);
    tabClicks.length = 0;
    started.actions.EdgeClick('left', 'effects');
    assert.equal(tabClicks.at(-1), 'effects');
  });
});

test('the Window menu tick is drawn from data-check, not a character typed in the CSS', () =>
{
  const css = readFileSync(new URL('../tools/score-studio/studio/theme/dockFloats.css', import.meta.url), 'utf8');
  assert.match(css, /\.dockws-window-item\.is-checked::before\s*\{\s*content:\s*attr\(data-check\)/);
  assert.equal(/[^\x00-\x7F]/.test(css.split('.dockws-window-item.is-checked')[1].split('}')[0]), false);
});

test('a pane hidden and shown again returns to its old place in the group, not the end', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage());
    const group = () => started.layout.FindGroup('effects');
    const before = [...group().children];
    const index = before.indexOf('effects');
    assert.ok(index >= 0 && index < before.length - 1, 'effects is not last');
    started.layout.Hide('effects');
    started.layout.Show('effects');
    assert.deepEqual(group().children, before);
    assert.equal(group().children.indexOf('effects'), index);
  });
});

test('the old index survives a save and a reload of the layout', () =>
{
  withKitDom((dom) =>
  {
    const storage = memoryStorage();
    fakeStudioPage(dom);
    const started = startWorkspace(storage);
    const before = [...started.layout.FindGroup('effects').children];
    started.layout.Hide('effects');
    started.actions.host.Refresh?.();
    started.Teardown();
    const again = startWorkspace(storage);
    again.layout.Show('effects');
    assert.deepEqual(again.layout.FindGroup('effects').children, before);
    again.Teardown();
  });
});

test('floating a pane out of a split lets the pane left behind take the whole space again', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(legacyStorage());
    const groupId = started.layout.FindGroup('properties').id;
    started.actions.MovePane('sandbox', { kind: 'split', node: groupId, side: 'bottom' });
    const groupElement = () => started.renderer.Root.querySelector(`[data-node="${groupId}"]`);
    assert.ok(groupElement(), 'the Properties group is drawn');
    assert.notEqual(groupElement().style.flex, '', 'in a split it has a share of the space');
    started.actions.MovePane('sandbox', { kind: 'float', rect: { left: 40, top: 40 } });
    assert.equal(started.layout.FindGroup('properties').id, groupId);
    assert.equal(groupElement().style.flex, '', 'alone again it carries no leftover share');
    started.Teardown();
  });
});

test('Studio opening the tab of an auto-hidden pane slides its flyout out', () =>
{
  withKitDom((dom, win) =>
  {
    let notify = null;
    win.MutationObserver = class
    {
      constructor(callback) { notify = callback; }
      observe() {}
      disconnect() {}
    };
    globalThis.MutationObserver = win.MutationObserver;
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.MovePane('sandbox', { kind: 'zone', zone: 'bottom' });
    started.layout.SetAutoHide('bottom', true);
    started.actions.CloseFlyout();
    dom.document.querySelector('.studio-tab[data-tab="cards"]').classList.remove('is-active');
    dom.document.querySelector('.studio-tab[data-tab="sandbox"]').classList.add('is-active');
    notify();
    assert.equal(started.flyout.IsOpen, true);
    assert.equal(started.flyout.PaneId, 'sandbox');
  });
});
