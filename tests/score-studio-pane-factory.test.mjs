// A pane whose content a module builds: the feature names its module, the dock calls Create when the
// pane is made and drops the element with the pane. No panel in the page is taken over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import { RegisterStudioModule } from '../tools/score-studio/studio/studioModuleRegistry.js';
import {
  InitFeatures,
  RegisterFeature,
  SetFeatureEnabled,
  UnregisterFeature,
} from '../tools/score-studio/studio/features/featureRegistry.js';

const RegisterPaneFactory = (id, create) => RegisterStudioModule(id, { Create: create });

const TIMELINE = {
  id: 'timeline',
  titleKey: 'dock.panes.timeline',
  enabled: true,
  module: 'timelineTest',
  content: {},
  hosts: ['pane'],
  defaultHost: 'pane',
  family: 'tool',
};

function run(body)
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const started = [];
    try
    {
      body(dom, (storage) =>
      {
        const workspace = startWorkspace(storage);
        started.push(workspace);
        return workspace;
      });
    }
    finally
    {
      started.forEach((workspace) => workspace.Teardown());
      InitFeatures({});
    }
  });
}

function registerFactory(dom, counter)
{
  RegisterPaneFactory('timelineTest', () =>
  {
    counter.built += 1;
    const element = dom.document.createElement('div');
    element.className = 'timeline-test';
    return element;
  });
}

test('a pane feature with a factory gets a pane holding the element the factory built', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    const counter = { built: 0 };
    registerFactory(dom, counter);
    const started = start(memoryStorage());
    RegisterFeature(TIMELINE);
    const pane = started.panes.get('timeline');
    assert.ok(pane);
    assert.equal(pane.Body.children[0].className, 'timeline-test');
    assert.equal(counter.built, 1);
    assert.equal(started.mounts.some((mount) => mount.paneId === 'timeline'), false);
  });
});

test('a feature with a factory is in the layout from the first draw when it is on at start', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    registerFactory(dom, { built: 0 });
    RegisterFeature(TIMELINE);
    const started = start(memoryStorage());
    assert.ok(started.layout.FindGroup('timeline'));
    assert.ok(started.renderer.Root.querySelector('.timeline-test'));
  });
});

test('switching the feature off drops the pane and its element; on builds a new one', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    const counter = { built: 0 };
    registerFactory(dom, counter);
    const started = start(memoryStorage());
    RegisterFeature(TIMELINE);
    SetFeatureEnabled('timeline', false);
    assert.equal(started.panes.has('timeline'), false);
    assert.equal(started.renderer.Root.querySelector('.timeline-test'), null);
    SetFeatureEnabled('timeline', true);
    assert.ok(started.renderer.Root.querySelector('.timeline-test'));
    assert.equal(counter.built, 2);
    UnregisterFeature('timeline');
    assert.equal(started.renderer.Root.querySelector('.timeline-test'), null);
  });
});

test('a factory that is not registered gives an empty pane, not a throw', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    const started = start(memoryStorage());
    RegisterFeature({
      ...TIMELINE,
      id: 'ghost',
      module: 'nobody',
    });
    assert.ok(started.panes.get('ghost'));
    assert.equal(started.panes.get('ghost').Body.children.length, 0);
  });
});

test('an element with a Dispose function is told when its pane goes', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    let disposed = 0;
    RegisterPaneFactory('timelineTest', () =>
    {
      const element = dom.document.createElement('div');
      element.Dispose = () =>
      {
        disposed += 1;
      };
      return element;
    });
    start(memoryStorage());
    RegisterFeature(TIMELINE);
    assert.equal(disposed, 0);
    SetFeatureEnabled('timeline', false);
    assert.equal(disposed, 1);
  });
});

test('dock off and on three times disposes every factory element it built', () =>
{
  run((dom, start) =>
  {
    fakeStudioPage(dom);
    const counts = { built: 0, disposed: 0 };
    RegisterPaneFactory('timelineTest', () =>
    {
      counts.built += 1;
      const element = dom.document.createElement('div');
      element.Dispose = () =>
      {
        counts.disposed += 1;
      };
      return element;
    });
    RegisterFeature(TIMELINE);
    for (let cycle = 0; cycle < 3; cycle += 1)
    {
      const workspace = start(memoryStorage());
      assert.equal(counts.built, cycle + 1);
      workspace.Teardown();
      assert.equal(counts.disposed, cycle + 1, 'every element built is disposed at teardown');
    }
  });
});
