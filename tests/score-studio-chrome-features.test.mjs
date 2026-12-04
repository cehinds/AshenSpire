// Features that live in the window's chrome, like the status bar: put in the page when the
// feature is on (and the dock, if it needs the dock), taken out and disposed when it is not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { ResolveFeatures } from '../tools/score-studio/studio/features/features.js';
import {
  ChromeFeatures,
  ChromeHost,
} from '../tools/score-studio/studio/features/chromeHost.js';
import { RegisterStudioModule } from '../tools/score-studio/studio/studioModuleRegistry.js';
import {
  InitFeatures,
  OnFeaturesChanged,
  RegisterFeature,
  ResolvedFeatures,
  SetFeatureEnabled,
  UnregisterFeature,
} from '../tools/score-studio/studio/features/featureRegistry.js';

const BAR = {
  id: 'testBar',
  titleKey: 'dock.panes.cards',
  hosts: ['chrome'],
  module: 'testBar',
  content: {},
};

test('chrome features are the ones with a chrome host, in order', () =>
{
  const resolved = ResolveFeatures({
    features: [
      { id: 'a', hosts: ['pane'] },
      { id: 'b', hosts: ['chrome'] },
      { id: 'c', hosts: ['pane', 'chrome'] },
    ],
  });
  assert.deepEqual(ChromeFeatures(resolved).map((entry) => entry.id), ['b', 'c']);
});

function makeHost(dom, getFeatures, isDockOn = () => true)
{
  const parent = dom.document.createElement('div');
  dom.document.body.append(parent);
  const counts = { built: 0, disposed: 0 };
  RegisterStudioModule('testBar', {
    Create: () =>
    {
      counts.built += 1;
      const element = dom.document.createElement('footer');
      element.Dispose = () =>
      {
        counts.disposed += 1;
      };
      return element;
    },
  });
  const host = new ChromeHost({ parent, getFeatures, isDockOn });
  return { host, parent, counts };
}

test('a chrome feature that is on is put in the page once, and left alone on the next sync', () =>
{
  withKitDom((dom) =>
  {
    const { host, parent, counts } = makeHost(dom, () => [BAR]);
    host.Sync();
    host.Sync();
    assert.equal(parent.children.length, 1);
    assert.equal(parent.children[0].getAttribute('data-feature'), 'testBar');
    assert.equal(counts.built, 1);
  });
});

test('a chrome feature that goes off is taken out and disposed, and comes back new', () =>
{
  withKitDom((dom) =>
  {
    let features = [BAR];
    const { host, parent, counts } = makeHost(dom, () => features);
    host.Sync();
    features = [];
    host.Sync();
    assert.equal(parent.children.length, 0);
    assert.equal(counts.disposed, 1);
    features = [BAR];
    host.Sync();
    assert.equal(parent.children.length, 1);
    assert.equal(counts.built, 2);
  });
});

test('a feature that requires the dock is in the page only while the dock is on', () =>
{
  withKitDom((dom) =>
  {
    let dockOn = false;
    const { host, parent, counts } = makeHost(
      dom,
      () => [{ ...BAR, requiresDock: true }],
      () => dockOn,
    );
    host.Sync();
    assert.equal(parent.children.length, 0);
    assert.equal(counts.built, 0);
    dockOn = true;
    host.Sync();
    assert.equal(parent.children.length, 1);
    dockOn = false;
    host.Sync();
    assert.equal(parent.children.length, 0);
    assert.equal(counts.disposed, 1);
  });
});

test('a chrome feature with no module is skipped, not thrown on', () =>
{
  withKitDom((dom) =>
  {
    const parent = dom.document.createElement('div');
    const host = new ChromeHost({
      parent,
      getFeatures: () => [{ id: 'orphan', hosts: ['chrome'], module: 'nope' }],
      isDockOn: () => true,
    });
    assert.doesNotThrow(() => host.Sync());
    assert.equal(parent.children.length, 0);
  });
});

test('the host follows the registry: switching off and on, registering and removing', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const { host, parent } = makeHost(dom, ResolvedFeatures);
    const stop = OnFeaturesChanged(() => host.Sync());
    RegisterFeature(BAR);
    assert.equal(parent.children.length, 1);
    SetFeatureEnabled('testBar', false);
    assert.equal(parent.children.length, 0);
    SetFeatureEnabled('testBar', true);
    assert.equal(parent.children.length, 1);
    UnregisterFeature('testBar');
    assert.equal(parent.children.length, 0);
    stop();
    InitFeatures({});
  });
});
