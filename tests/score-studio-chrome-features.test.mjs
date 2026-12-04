// Features that live in the window's chrome, like the status bar: put in the page when the
// feature is on, taken out when it is off, built by a factory the feature names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { ResolveFeatures } from '../tools/score-studio/studio/features/features.js';
import {
  ChromeFeatures,
  ChromeHost,
  RegisterChromeFactory,
} from '../tools/score-studio/studio/features/chromeHost.js';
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
  content: { chromeFactory: 'testBar' },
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

function makeHost(dom, getFeatures)
{
  const parent = dom.document.createElement('div');
  dom.document.body.append(parent);
  let built = 0;
  RegisterChromeFactory('testBar', () =>
  {
    built += 1;
    return dom.document.createElement('footer');
  });
  const host = new ChromeHost({
    parent,
    getFeatures,
  });
  return {
    host,
    parent,
    built: () => built,
  };
}

test('a chrome feature that is on is put in the page once, and left alone on the next sync', () =>
{
  withKitDom((dom) =>
  {
    const { host, parent, built } = makeHost(dom, () => [BAR]);
    host.Sync();
    host.Sync();
    assert.equal(parent.children.length, 1);
    assert.equal(parent.children[0].getAttribute('data-feature'), 'testBar');
    assert.equal(built(), 1);
  });
});

test('a chrome feature that goes off is taken out, and comes back as a new element', () =>
{
  withKitDom((dom) =>
  {
    let features = [BAR];
    const { host, parent, built } = makeHost(dom, () => features);
    host.Sync();
    features = [];
    host.Sync();
    assert.equal(parent.children.length, 0);
    features = [BAR];
    host.Sync();
    assert.equal(parent.children.length, 1);
    assert.equal(built(), 2);
  });
});

test('a chrome feature with no factory is skipped, not thrown on', () =>
{
  withKitDom((dom) =>
  {
    const parent = dom.document.createElement('div');
    const host = new ChromeHost({
      parent,
      getFeatures: () => [{ id: 'orphan', hosts: ['chrome'], content: { chromeFactory: 'nope' } }],
    });
    assert.doesNotThrow(() => host.Sync());
    assert.equal(parent.children.length, 0);
  });
});

test('the host follows the registry: switching the feature off and on, registering and removing', () =>
{
  withKitDom((dom) =>
  {
    InitFeatures({});
    const parent = dom.document.createElement('div');
    dom.document.body.append(parent);
    RegisterChromeFactory('testBar', () => dom.document.createElement('footer'));
    const host = new ChromeHost({
      parent,
      getFeatures: ResolvedFeatures,
    });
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
