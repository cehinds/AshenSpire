// Sections torn off a pane into panes of their own: tear-off and put-back, the layout that
// remembers them across a reload, the narrow switch, and the section header's menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeMedia,
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import { SectionMenuAt } from '../tools/score-studio/studio/dock/dockMenus.js';
import { SectionMenuItems } from '../tools/score-studio/studio/dock/dockMenu.js';

const BASICS = 'section:properties:basics';
const echo = (key) => key;
const section = (dom, key) => dom.document.querySelector(`details[data-section="${key}"]`);
const inspectorKeys = (dom) => dom.document.getElementById('card-inspector').children
  .map((child) => child.getAttribute('data-section') ?? 'home');

test('tearing a section off puts it in a pane of its own and leaves a placeholder behind', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const paneId = started.actions.TearOffSection('properties', 'basics');
    assert.equal(paneId, BASICS);
    const pane = started.panes.get(paneId);
    assert.equal(section(dom, 'basics').parentNode, pane.Body);
    assert.equal(pane.Title, 'Basics');
    assert.equal(section(dom, 'basics').open, true);
    assert.deepEqual(inspectorKeys(dom), ['home', 'features', 'upgrade']);
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup(paneId).id), 'float');
    const windowElement = started.renderer.Root.querySelector('.dockws-float');
    assert.ok(windowElement.querySelector(`[data-pane="${paneId}"]`));
    const head = windowElement.querySelector('.dockws-pane-head');
    assert.equal(head, null, 'the section has its own header');
    assert.equal(started.actions.TearOffSection('properties', 'basics'), null, 'only once');
    assert.equal(started.actions.TearOffSection('properties', 'nothing'), null);
  });
});

test('closing the pane puts the section back at its old position', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.TearOffSection('properties', 'features');
    assert.deepEqual(inspectorKeys(dom), ['basics', 'home', 'upgrade']);
    started.actions.Close('section:properties:features');
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
    assert.equal(started.panes.has('section:properties:features'), false);
    assert.deepEqual(started.layout.sectionPanes, {});
    assert.equal(started.renderer.Root.querySelector('.dockws-float'), null);
  });
});

test('closing the window of a torn-off section puts it back too', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.TearOffSection('properties', 'upgrade');
    started.renderer.Root.querySelector('.dockws-float-close').click();
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
    assert.deepEqual(started.layout.sectionPanes, {});
  });
});

test('several torn-off sections return to the right places in any order', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const keys = ['basics', 'features', 'upgrade'];
    keys.forEach((key) => started.actions.TearOffSection('properties', key));
    assert.deepEqual(inspectorKeys(dom), ['home', 'home', 'home']);
    started.actions.PutBackSection('section:properties:upgrade');
    started.actions.PutBackSection('section:properties:basics');
    started.actions.PutBackSection('section:properties:features');
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
  });
});

test('a torn-off section is saved with the layout and torn off again on a reload', () =>
{
  const storage = memoryStorage();
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(storage);
    started.actions.TearOffSection('sandbox', 'sandbox-log');
    const saved = JSON.parse(storage.values.get('scoreStudio.dock.layout'));
    assert.deepEqual(saved.sectionPanes, {
      'section:sandbox:sandbox-log': { host: 'sandbox', section: 'sandbox-log' },
    });
  });
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(storage);
    const paneId = 'section:sandbox:sandbox-log';
    assert.equal(section(dom, 'sandbox-log').parentNode, started.panes.get(paneId).Body);
    assert.equal(started.layout.ZoneOf(started.layout.FindGroup(paneId).id), 'float');
    started.actions.Close(paneId);
    assert.equal(section(dom, 'sandbox-log').parentNode.id, 'tab-sandbox');
  });
});

test('a saved section that no longer exists in Studio is dropped on load', () =>
{
  const storage = memoryStorage();
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    startWorkspace(storage).actions.TearOffSection('properties', 'basics');
  });
  withKitDom((dom) =>
  {
    const page = fakeStudioPage(dom);
    section(dom, 'basics').remove();
    const started = startWorkspace(storage);
    assert.deepEqual(started.layout.sectionPanes, {});
    assert.equal(started.panes.has(BASICS), false);
    assert.ok(page.main);
  });
});

test('going narrow puts a torn-off section home and going wide tears it off again', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const media = fakeMedia();
    const started = startWorkspace(memoryStorage(), media);
    started.actions.TearOffSection('properties', 'basics');
    media.setNarrow(true);
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
    media.setNarrow(false);
    assert.deepEqual(inspectorKeys(dom), ['home', 'features', 'upgrade']);
    assert.equal(section(dom, 'basics').parentNode, started.panes.get(BASICS).Body);
  });
});

test('the menu of a section header offers Open as pane, and Put back once it is a pane', () =>
{
  assert.deepEqual(SectionMenuItems(false, echo).map((item) => item.action), ['tearOff']);
  assert.deepEqual(SectionMenuItems(false, echo).map((item) => item.label), ['dock.menu.tearOff']);
  assert.deepEqual(SectionMenuItems(true, echo).map((item) => item.action), ['putBack']);
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const host = {
      panes: started.panes,
      layout: started.layout,
      actions: started.actions,
      Sections: () => started.sections,
    };
    const head = section(dom, 'basics').querySelector('summary');
    const menu = SectionMenuAt(head, host, echo);
    assert.equal(menu.items[0].action, 'tearOff');
    assert.deepEqual(menu.items[0].args, { host: 'properties', section: 'basics' });
    started.actions.RunMenuAction(menu.items[0].action, menu.items[0].args);
    assert.ok(started.panes.has(BASICS));
    const tornHead = section(dom, 'basics').querySelector('summary');
    const tornMenu = SectionMenuAt(tornHead, host, echo);
    assert.equal(tornMenu.items[0].action, 'putBack');
    started.actions.RunMenuAction(tornMenu.items[0].action, tornMenu.items[0].args);
    assert.equal(started.panes.has(BASICS), false);
    assert.equal(SectionMenuAt(dom.document.body, host, echo), null);
  });
});

test('Window panes list leaves torn-off sections out', () =>
{
  const storage = memoryStorage();
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    startWorkspace(storage).actions.TearOffSection('properties', 'basics');
  });
  withKitDom((dom) =>
  {
    const page = fakeStudioPage(dom);
    const started = startWorkspace(storage);
    const items = page.windowHost.querySelectorAll('.dockws-window-item');
    assert.equal(started.panes.size, items.length + 1);
    assert.ok(items.every((item) => !item.getAttribute('data-dock-pane').startsWith('section:')));
  });
});

test('a section dropped outside its pane becomes a window where it was dropped', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.renderer.Root.box = {
      left: 100,
      top: 50,
      width: 1000,
      height: 700,
    };
    const element = section(dom, 'features');
    dom.document.dispatchEvent(new dom.Event('studio-section-tearoff', {
      detail: {
        section: element,
        x: 600,
        y: 300,
      },
    }));
    const paneId = 'section:properties:features';
    assert.equal(element.parentNode, started.panes.get(paneId).Body);
    const rect = started.layout.floats[started.layout.FindGroup(paneId).id];
    assert.ok(rect.left > 0 && rect.left < 600 - 100, `window left ${rect.left} is under the drop`);
    assert.equal(rect.top, 300 - 50 - 12);
  });
});

test('a section already torn off, or an unknown element, dropped outside does nothing', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.TearOffSection('properties', 'features');
    const element = section(dom, 'features');
    const outside = (target) =>
    {
      dom.document.dispatchEvent(new dom.Event('studio-section-tearoff', {
        detail: {
          section: target,
          x: 10,
          y: 10,
        },
      }));
    };
    outside(element);
    outside(dom.document.createElement('details'));
    assert.deepEqual(Object.keys(started.layout.sectionPanes), ['section:properties:features']);
  });
});

test('after a teardown the tear-off listener is gone', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const media = fakeMedia();
    const started = startWorkspace(memoryStorage(), media);
    media.setNarrow(true);
    dom.document.dispatchEvent(new dom.Event('studio-section-tearoff', {
      detail: {
        section: section(dom, 'basics'),
        x: 10,
        y: 10,
      },
    }));
    assert.deepEqual(started.layout.sectionPanes, {});
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
  });
});

test('applying a layout that drops a torn-off section puts the section back in its host', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.TearOffSection('properties', 'basics');
    assert.equal(started.layoutManager.Apply('Playtesting'), true);
    assert.deepEqual(started.layout.sectionPanes, {});
    assert.equal(started.panes.has(BASICS), false);
    assert.deepEqual(inspectorKeys(dom), ['basics', 'features', 'upgrade']);
    assert.equal(started.renderer.Root.querySelector(`[data-pane="${BASICS}"]`), null);
    started.Teardown();
  });
});

test('applying a layout that holds a torn-off section creates and mounts its pane', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    started.actions.TearOffSection('properties', 'basics');
    const name = 'With Basics';
    started.book.Save(name, started.layout.ToJSON());
    started.actions.Close(BASICS);
    assert.equal(started.panes.has(BASICS), false);
    assert.equal(started.layoutManager.Apply(name), true);
    const pane = started.panes.get(BASICS);
    assert.ok(pane);
    assert.equal(section(dom, 'basics').parentNode, pane.Body);
    assert.ok(started.renderer.Root.querySelector(`[data-pane="${BASICS}"]`));
    assert.deepEqual(inspectorKeys(dom), ['home', 'features', 'upgrade']);
    started.Teardown();
  });
});
