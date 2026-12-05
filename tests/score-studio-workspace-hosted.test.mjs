// The hosted panes (docs/design/studio-mockup-port.md, task 3.9): the config names real panes,
// elements and words, and the element mover puts a parked element into a pane body and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUDIO_URL = '../tools/score-studio/';
const read = (path) => readFileSync(
  fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
  'utf8',
);
const readJson = (path) => JSON.parse(read(path));
const hosted = readJson('studio/workspace/config/hosted.json');
const panes = readJson('studio/workspace/config/panes.json');
const menuMap = readJson('studio/workspace/menus/menuMap.json');
const words = readJson('studioText/workspaceHosted.json');
const paneTitles = readJson('studioText/workspacePanels.json').panes;
const page = read('index.html');
const paneIds = new Set(panes.panes.map((pane) => pane.id));

class FakeNode
{
  constructor(connected = true)
  {
    this.parentNode = null;
    this.nextSibling = null;
    this.children = [];
    this.attributes = new Map();
    this.connectedFlag = connected;
    this.detachCount = 0;
    this.style = {
      values: new Map(),
      setProperty(name, value) { this.values.set(name, value); },
      removeProperty(name) { this.values.delete(name); },
    };
  }

  get isConnected() { return this.connectedFlag && (!this.parentNode || this.parentNode.isConnected); }

  setAttribute(name, value) { this.attributes.set(name, value); }

  removeAttribute(name) { this.attributes.delete(name); }

  insertBefore(node, before)
  {
    node.parentNode?.detach(node);
    const at = before ? this.children.indexOf(before) : this.children.length;
    this.children.splice(at, 0, node);
    node.parentNode = this;
    this.relink();
  }

  append(node) { this.insertBefore(node, null); }

  // Like the browser's moveBefore: the node changes parent without leaving the page.
  moveBefore(node, before)
  {
    const kept = node.detachCount;
    this.insertBefore(node, before);
    node.detachCount = kept;
  }

  contains(node)
  {
    for (let at = node; at; at = at.parentNode)
    {
      if (at === this) { return true; }
    }
    return false;
  }

  detach(node)
  {
    this.children.splice(this.children.indexOf(node), 1);
    node.detachCount += 1;
    node.parentNode = null;
    node.nextSibling = null;
    this.relink();
  }

  relink() { this.children.forEach((child, at) => { child.nextSibling = this.children[at + 1] ?? null; }); }
}

const mover = await import('../tools/score-studio/studio/workspace/hosted/hostElement.js');

test('every hosted pane is a pane the layout knows', () =>
{
  const named = [
    hosted.play.pane,
    hosted.terminal.pane,
    hosted.git.pane,
    hosted.history.pane,
    ...hosted.toolPanes.list.map((tool) => tool.id),
  ];
  assert.deepEqual(named.filter((id) => !paneIds.has(id)), []);
});

test('no menu row opens a git view pane other than Git itself', () =>
{
  const rows = Object.values(menuMap.menus).flat()
    .filter((row) => row.action === 'pane')
    .map((row) => row.arg);
  assert.deepEqual(rows.filter((id) => panes.gitViewPanes.includes(id)), []);
});

test('each tool pane has a title, a Window row, its element and its start', () =>
{
  const windowRows = menuMap.menus.Window.filter((row) => row.action === 'pane').map((row) => row.arg);
  hosted.toolPanes.list.forEach((tool) =>
  {
    assert.ok(paneTitles[tool.id], `${tool.id} needs a title`);
    assert.ok(windowRows.includes(tool.id), `${tool.id} needs a Window row`);
    assert.ok(page.includes(`id="${tool.selector.slice(1)}"`), `${tool.selector} is on the page`);
    assert.ok(tool.start === null || hosted.start[tool.start], `${tool.id} start is known`);
    if (tool.tab)
    {
      assert.ok(page.includes(`data-tab="${tool.tab}"`), `${tool.tab} button is on the page`);
    }
  });
});

test('the Play host is on the page and the tool panes start closed', () =>
{
  assert.ok(page.includes(`id="${hosted.play.selector.slice(1)}"`));
  const layouts = readJson('studio/workspace/config/layouts.json');
  const placed = Object.values(layouts.defaultPanels.zones).flat();
  hosted.toolPanes.list.forEach((tool) => assert.ok(!placed.includes(tool.id)));
});

test('the words each pane reads are in workspaceHosted.json', () =>
{
  const groups = {
    'playPane.js': words.play,
    'terminalPane.js': words.terminal,
  };
  Object.entries(groups).forEach(([file, group]) =>
  {
    const source = read(`studio/workspace/hosted/${file}`);
    const keys = [...source.matchAll(/words\(\s*[`']([\w.]+[\w])['`]/g)].map((match) => match[1]);
    keys.forEach((key) =>
    {
      const found = key.split('.').reduce((node, part) => node?.[part], group);
      assert.notEqual(found, undefined, `${file}: ${key}`);
    });
  });
  hosted.terminal.tabs.forEach((tab) =>
  {
    assert.ok(words.terminal.tabs[tab], tab);
    assert.ok(words.terminal.tabTips[tab], tab);
  });
  assert.ok(words.git.branches && words.git.branchesTip && words.tools.missing);
});

test('a parked element moves into a pane body and goes home when the body leaves', () =>
{
  const legacy = new FakeNode();
  const before = new FakeNode();
  const element = new FakeNode();
  const after = new FakeNode();
  [before, element, after].forEach((node) => legacy.append(node));
  const body = new FakeNode();
  mover.HostElement('X:test', element, body, { styled: true });
  assert.equal(element.parentNode, body);
  assert.ok(element.attributes.has('data-studio-hosted'));
  assert.equal(element.style.values.get('display'), 'flex');
  assert.equal(mover.HostKeyOf(element), 'X:test');
  body.connectedFlag = false;
  mover.ReleaseDetached();
  assert.equal(element.parentNode, legacy);
  assert.equal(element.nextSibling, after);
  assert.ok(!element.attributes.has('data-studio-hosted'));
  assert.equal(element.style.values.size, 0);
  assert.equal(mover.HostKeyOf(element), null);
});

test('a redraw finds the hosted element in its old body and keeps it in the pane', () =>
{
  const legacy = new FakeNode();
  const element = new FakeNode();
  legacy.append(element);
  const oldBody = new FakeNode();
  mover.HostElement('X:redraw', element, oldBody, { styled: true });
  oldBody.connectedFlag = false;
  assert.equal(mover.HostedElementOf('X:redraw'), element);
  const newBody = new FakeNode();
  mover.HostElement('X:redraw', mover.HostedElementOf('X:redraw'), newBody, { styled: true });
  mover.ReleaseDetached();
  assert.equal(element.parentNode, newBody);
  assert.equal(mover.HostKeyOf(element), 'X:redraw');
  assert.ok(element.attributes.has('data-studio-hosted'));
  newBody.connectedFlag = false;
  mover.ReleaseDetached();
  assert.equal(element.parentNode, legacy);
  assert.equal(mover.HostedElementOf('X:redraw'), null);
});

test('a redraw parks a hosted element and puts it in the new body without detaching it', () =>
{
  const page = new FakeNode();
  globalThis.document = {
    createElement: () => new FakeNode(),
    body: page,
  };
  const frame = new FakeNode();
  page.append(frame);
  const oldBody = new FakeNode();
  frame.append(oldBody);
  const element = new FakeNode();
  const outside = new FakeNode();
  page.append(outside);
  const elsewhere = new FakeNode();
  mover.HostElement('X:keep', element, oldBody);
  mover.HostElement('X:away', elsewhere, outside);
  element.detachCount = 0;
  elsewhere.detachCount = 0;
  mover.ParkHosted(frame);
  frame.detach(oldBody);
  const newBody = new FakeNode();
  frame.append(newBody);
  mover.HostElement('X:keep', mover.HostedElementOf('X:keep'), newBody);
  mover.PlaceParked();
  mover.ReleaseDetached();
  assert.equal(element.parentNode, newBody);
  assert.equal(element.detachCount, 0);
  assert.ok(element.isConnected);
  assert.equal(elsewhere.parentNode, outside);
  assert.equal(elsewhere.detachCount, 0);
  assert.equal(mover.HostKeyOf(element), 'X:keep');
  frame.detach(newBody);
  newBody.connectedFlag = false;
  mover.ReleaseDetached();
  assert.equal(mover.HostedElementOf('X:keep'), null);
  mover.ReleaseHosted('X:away');
  delete globalThis.document;
});

test('the tool panes and Playtest ask the registry for their element before the page', () =>
{
  ['toolPanes', 'playPane'].forEach((file) =>
  {
    const source = read(`studio/workspace/hosted/${file}.js`);
    assert.match(source, /HostedElementOf\([^)]*\) \?\?/);
  });
});

test('a second pane takes the element and the first is told', () =>
{
  const legacy = new FakeNode();
  const element = new FakeNode();
  legacy.append(element);
  const first = new FakeNode();
  const second = new FakeNode();
  let lost = 0;
  mover.HostElement('A', element, first, { onLost: () => { lost += 1; } });
  mover.HostElement('B', element, second);
  assert.equal(lost, 1);
  assert.equal(element.parentNode, second);
  mover.ReleaseHosted('B');
  assert.equal(element.parentNode, legacy);
});

test('a start action runs once, after its body is on the page', () =>
{
  const body = new FakeNode(false);
  const element = new FakeNode();
  new FakeNode().append(element);
  let started = 0;
  mover.HostElement('S', element, body, { start: () => { started += 1; } });
  mover.RunPendingStarts();
  assert.equal(started, 0);
  body.connectedFlag = true;
  mover.RunPendingStarts();
  mover.RunPendingStarts();
  assert.equal(started, 1);
  mover.ReleaseHosted('S');
});

test('a pane-built element is disposed and removed, never parked', () =>
{
  const body = new FakeNode();
  const built = new FakeNode();
  let disposed = 0;
  built.Dispose = () => { disposed += 1; };
  built.remove = () => built.parentNode?.detach(built);
  mover.HostElement('Y', built, body, { created: true });
  assert.equal(built.parentNode, body);
  mover.ReleaseHosted('Y');
  assert.equal(disposed, 1);
  assert.equal(built.parentNode, null);
});
