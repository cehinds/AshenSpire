// The dock workspace's pane classes, its flag decision and its renderer's DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import { ResolvePane } from '../tools/score-studio/studio/dock/dockConfig.js';
import {
  CreatePane,
  DocumentPane,
  InspectorPane,
  PANE_CLASSES,
  StudioPane,
  ToolPane,
} from '../tools/score-studio/studio/dock/studioPane.js';

const DOCK_DIR = '../tools/score-studio/studio/dock/';
const REGISTRY = JSON.parse(
  readFileSync(new URL(`${DOCK_DIR}dockPanes.json`, import.meta.url), 'utf8'),
);
const echo = (key) => key;
const resolve = (paneId) => ResolvePane(REGISTRY, paneId);

test('the family class string picks the pane class, and a family with none is a StudioPane', () =>
{
  withKitDom(() =>
  {
    const names = Object.keys(PANE_CLASSES).sort();
    assert.deepEqual(names, ['DocumentPane', 'InspectorPane', 'ToolPane']);
    assert.ok(CreatePane(resolve('cards'), { text: echo }) instanceof DocumentPane);
    assert.ok(CreatePane(resolve('deploy'), { text: echo }) instanceof ToolPane);
    assert.ok(CreatePane(resolve('properties'), { text: echo }) instanceof InspectorPane);
    const plain = CreatePane({ id: 'x', family: 'pane', titleKey: 'x.title' }, { text: echo });
    assert.equal(plain.constructor, StudioPane);
  });
});

test('title bar buttons follow the family flags; documents have no title bar', () =>
{
  withKitDom(() =>
  {
    const documentPane = CreatePane(resolve('cards'), { text: echo });
    assert.equal(documentPane.Head, null);
    const tool = CreatePane(resolve('deploy'), { text: echo });
    const toolActions = tool.Head.querySelectorAll('button')
      .map((b) => b.getAttribute('data-action'));
    assert.deepEqual(toolActions, ['pin', 'fold', 'close']);
    const inspector = CreatePane(resolve('properties'), { text: echo });
    const inspectorActions = inspector.Head.querySelectorAll('button')
      .map((b) => b.getAttribute('data-action'));
    assert.deepEqual(inspectorActions, ['pin', 'fold']);
    assert.equal(inspector.Title, 'dock.panes.properties');
  });
});

test('title bar buttons call the actions, and fold toggles the folded class', () =>
{
  withKitDom(() =>
  {
    const calls = [];
    const pane = CreatePane(resolve('deploy'), {
      text: echo,
      actions: {
        onPin: (id) => calls.push(['pin', id]),
        onClose: (id) => calls.push(['close', id]),
      },
    });
    const button = (action) => pane.Head.querySelector(`[data-action="${action}"]`);
    button('pin').click();
    button('close').click();
    assert.deepEqual(calls, [['pin', 'deploy'], ['close', 'deploy']]);
    button('fold').click();
    assert.equal(pane.isFolded, true);
    assert.equal(pane.Element.classList.contains('is-folded'), true);
    button('fold').click();
    assert.equal(pane.isFolded, false);
  });
});

test('Mount moves a node into the body once, and activation calls the hooks', () =>
{
  withKitDom((dom) =>
  {
    const hooks = [];
    class Spy extends ToolPane
    {
      OnActivate() { hooks.push('activate'); }
      OnShow() { hooks.push('show'); }
    }
    const pane = new Spy(resolve('deploy'), { text: echo });
    const node = dom.document.createElement('section');
    pane.Mount(node);
    pane.Mount(node);
    assert.equal(pane.Body.children.length, 1);
    assert.equal(node.parentNode, pane.Body);
    pane.SetActive(true);
    pane.SetActive(true);
    pane.SetShown(true);
    pane.SetShown(true);
    assert.deepEqual(hooks, ['activate', 'show']);
  });
});
