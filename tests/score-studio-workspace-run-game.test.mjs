// Run shows the game in the workspace (docs/design/studio-mockup-port.md, task 3.9): the Playtest
// pane opens (or its tab is shown) and the game frame reloads; with the config off, the Inspector
// shows its Play view instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import topbar from '../tools/score-studio/studio/workspace/config/topbar.json' with { type: 'json' };
import playConfig from '../tools/score-studio/studio/playView.json' with { type: 'json' };
import { DefaultPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { PlacedPanel } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';

const FRAME_SRC = 'game.html';
const frame = {
  dataset: { [playConfig.dataSrcField]: FRAME_SRC },
  src: '',
};

globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, removeEventListener() {}, getElementById: () => frame };
globalThis.location = { hostname: 'localhost' };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const { ShowGame } = await import('../tools/score-studio/studio/workspace/topbar/showGame.js');
const { CurrentView } = await import(
  '../tools/score-studio/studio/workspace/inspector/inspectorState.js'
);

function startClosed()
{
  const panels = NormalizeLayout(DefaultPanels());
  store.ResetPanelsStore();
  store.SetPanels(panels);
  frame.src = '';
}

test('Run opens a closed Playtest pane and reloads the game', () =>
{
  startClosed();
  assert.equal(PlacedPanel(store.GetPanels(), topbar.runPlaces.pane), false);
  ShowGame();
  assert.equal(PlacedPanel(store.GetPanels(), topbar.runPlaces.pane), true);
  assert.ok(frame.src.startsWith(FRAME_SRC));
  assert.ok(frame.src.includes(playConfig.reloadParam));
});

test('Run with the Playtest pane open leaves it where it is', () =>
{
  startClosed();
  ShowGame();
  const before = JSON.stringify(store.GetPanels());
  ShowGame();
  assert.equal(JSON.stringify(store.GetPanels()), before);
});

test('with openWhenClosed off, Run shows the Inspector Play view', () =>
{
  startClosed();
  topbar.runPlaces.openWhenClosed = false;
  try
  {
    ShowGame();
  }
  finally
  {
    topbar.runPlaces.openWhenClosed = true;
  }
  assert.equal(PlacedPanel(store.GetPanels(), topbar.runPlaces.pane), false);
  assert.equal(CurrentView(), 'play');
});
