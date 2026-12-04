// One owner: a feature shown as a dock pane leaves the Properties views, and comes back when its
// pane closes or the dock goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  fakeMedia,
  fakeStudioPage,
  memoryStorage,
  startWorkspace,
} from './helpers/dock-workspace-fixture.mjs';
import { CurrentViews } from '../tools/score-studio/studio/features/featureViews.js';
import { ResolveFeatures } from '../tools/score-studio/studio/features/features.js';
import {
  IsFeaturePaneShown,
  OnDockPanesChanged,
} from '../tools/score-studio/studio/dock/dockWorkspace.js';
import { FEATURE_ENTRIES } from './helpers/dock-registry.mjs';

const OLD_VIEW_IDS = ['properties', 'design', 'weights', 'decks', 'icons', 'rules', 'play'];
const resolved = ResolveFeatures({ features: FEATURE_ENTRIES });
const ids = (views) => views.map((view) => view.id);
const label = (key) => `text:${key}`;

test('the views list gives id, label and element selector, in the old order', () =>
{
  const views = CurrentViews(resolved, () => false, label);
  assert.deepEqual(ids(views), OLD_VIEW_IDS);
  assert.deepEqual(views[0], {
    id: 'properties',
    label: 'text:editorDock.views.properties',
    selector: null,
  });
  assert.equal(views.find((view) => view.id === 'design').selector, '#tab-art');
  assert.equal(views.find((view) => view.id === 'play').selector, '#play-game-host');
  assert.equal(views.find((view) => view.id === 'decks').selector, null);
});

test('a feature shown as a pane is not a view', () =>
{
  const views = CurrentViews(resolved, (id) => id === 'play', label);
  assert.deepEqual(ids(views), OLD_VIEW_IDS.filter((id) => id !== 'play'));
});

test('with the dock on the Play pane owns Play, and closing the pane gives the view back', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const started = startWorkspace(memoryStorage());
    const views = () => ids(CurrentViews(resolved, IsFeaturePaneShown, label));
    assert.equal(IsFeaturePaneShown('play'), true);
    assert.deepEqual(views(), OLD_VIEW_IDS.filter((id) => id !== 'play'));
    started.actions.Close('play');
    assert.equal(IsFeaturePaneShown('play'), false);
    assert.deepEqual(views(), OLD_VIEW_IDS);
    started.actions.Reveal('play');
    assert.deepEqual(views(), OLD_VIEW_IDS.filter((id) => id !== 'play'));
  });
});

test('tearing the dock down gives every feature back its view', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const media = fakeMedia();
    startWorkspace(memoryStorage(), media);
    media.setNarrow(true);
    assert.equal(IsFeaturePaneShown('play'), false);
    assert.deepEqual(ids(CurrentViews(resolved, IsFeaturePaneShown, label)), OLD_VIEW_IDS);
    media.setNarrow(false);
    assert.equal(IsFeaturePaneShown('play'), true);
  });
});

test('listeners hear when a pane is shown or hidden, and when the dock comes and goes', () =>
{
  withKitDom((dom) =>
  {
    fakeStudioPage(dom);
    const media = fakeMedia();
    const heard = [];
    OnDockPanesChanged(() => heard.push(IsFeaturePaneShown('play')));
    const started = startWorkspace(memoryStorage(), media);
    heard.length = 0;
    started.actions.Close('play');
    started.actions.Reveal('play');
    media.setNarrow(true);
    assert.deepEqual(heard.slice(0, 2), [false, true]);
    assert.equal(heard.at(-1), false, 'and once more when the dock goes');
  });
});
