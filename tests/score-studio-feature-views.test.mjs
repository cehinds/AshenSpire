// The Properties views: a feature shown as a pane is not a view, and a missing view is reported.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CurrentViews } from '../tools/score-studio/studio/features/featureViews.js';
import { ResolveFeatures } from '../tools/score-studio/studio/features/features.js';
import { FEATURE_ENTRIES } from './helpers/feature-entries.mjs';

const OLD_VIEW_IDS = ['properties', 'design', 'weights', 'decks', 'icons', 'rules', 'play'];
const resolved = ResolveFeatures({ features: FEATURE_ENTRIES });
const ids = (views) => views.map((view) => view.id);
const label = (key) => `text:${key}`;

test('the views list gives each view its id, label, element and behaviour, in the old order', () =>
{
  const views = CurrentViews(resolved, () => false, label);
  const byId = (id) => views.find((view) => view.id === id);
  assert.deepEqual(ids(views), OLD_VIEW_IDS);
  assert.equal(byId('properties').label, 'text:editorDock.views.properties');
  assert.equal(byId('properties').selector, null);
  assert.equal(byId('properties').scope, 'card');
  assert.equal(byId('design').selector, '#tab-art');
  assert.equal(byId('play').selector, '#play-game-host');
  assert.equal(byId('decks').factory, 'deckList');
  assert.equal(byId('decks').hostsEntity, true);
  assert.equal(byId('icons').factory, 'cardIcons');
  assert.equal(byId('weights').toolbar, '.weights-toolbar');
  assert.equal(byId('weights').contextLabel, 'text:editorDock.contextFields.weights');
  assert.equal(byId('rules').scopeTextKey, 'editorDock.scope.rules');
  assert.equal(byId('rules').selector, '#tab-content');
  assert.equal(views.filter((view) => view.hostsEntity).length, 1, 'only Decks hosts the entity');
});

test('a feature shown as a pane is not a view', () =>
{
  const views = CurrentViews(resolved, (id) => id === 'play', label);
  assert.deepEqual(ids(views), OLD_VIEW_IDS.filter((id) => id !== 'play'));
});

const {
  ResolveMissingView,
} = await import('../tools/score-studio/studio/features/featureViews.js');
const { readFileSync } = await import('node:fs');
const MENU = JSON.parse(readFileSync(
  new URL('../tools/score-studio/studio/menuCommands.json', import.meta.url),
  'utf8',
));
const MENU_VIEWS = MENU.menus
  .flatMap((menu) => menu.entries)
  .filter((entry) => entry.action === 'customizationView')
  .map((entry) => entry.view);

function resolverDeps(overrides = {})
{
  const notices = [];
  const revealed = [];
  return {
    notices,
    revealed,
    deps: {
      known: FEATURE_ENTRIES,
      resolved,
      revealPane: (id) =>
      {
        revealed.push(id);
        return true;
      },
      notify: (message) => notices.push(message),
      text: (key, tokens = {}) => [key, tokens.view].filter(Boolean).join(':'),
      ...overrides,
    },
  };
}

test('a view that is a dock pane right now is revealed there, never thrown on', () =>
{
  const { deps, revealed, notices } = resolverDeps();
  assert.equal(ResolveMissingView('play', deps), 'revealed');
  assert.deepEqual(revealed, ['play']);
  assert.deepEqual(notices, []);
});

test('a view whose feature is switched off says so and stays', () =>
{
  const off = ResolveFeatures({ features: FEATURE_ENTRIES, disabled: ['play', 'weights'] });
  const { deps, revealed, notices } = resolverDeps({ resolved: off });
  assert.equal(ResolveMissingView('play', deps), 'off');
  assert.equal(ResolveMissingView('weights', deps), 'off');
  assert.deepEqual(revealed, []);
  assert.deepEqual(notices, [
    'editorDock.viewOff:editorDock.views.play',
    'editorDock.viewOff:editorDock.views.weights',
  ]);
});

test('a view nobody knows is reported, not thrown', () =>
{
  const { deps, notices } = resolverDeps();
  assert.equal(ResolveMissingView('nothing', deps), 'unknown');
  assert.deepEqual(notices, ['editorDock.viewUnknown:nothing']);
});

test('a pane that cannot be revealed (the dock is off) reads as off, not as revealed', () =>
{
  const { deps, notices } = resolverDeps({ revealPane: () => false });
  assert.equal(ResolveMissingView('play', deps), 'off');
  assert.equal(notices.length, 1);
});

test('every view the Window menu opens is a view feature, and none of them can throw', () =>
{
  const known = new Set(FEATURE_ENTRIES.map((entry) => entry.viewId ?? entry.id));
  const ids = MENU_VIEWS.filter((view) => view !== 'gameRules');
  assert.ok(ids.includes('play') && ids.includes('decks'));
  for (const view of ids)
  {
    assert.ok(known.has(view), `${view} is a feature view`);
    const dockOn = resolverDeps();
    const shownAsPane = view === 'play';
    const available = CurrentViews(resolved, (id) => id === 'play', label).map((entry) => entry.id);
    if (!available.includes(view))
    {
      assert.equal(shownAsPane, true);
      assert.equal(ResolveMissingView(view, dockOn.deps), 'revealed');
    }
  }
});

