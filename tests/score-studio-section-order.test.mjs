// Sections reorder by their headers: the ordering and its persistence, the header drag, the
// keyboard move and a drop outside the container that asks the dock for a pane of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withKitDom } from './helpers/dom.mjs';
import {
  MoveSection,
  OrderedNames,
  PlaceInOrder,
  SectionName,
  SectionsOf,
} from '../tools/score-studio/studio/sectionOrderModel.js';
import { WireSectionDrag } from '../tools/score-studio/studio/sectionDrag.js';

const CONFIG = JSON.parse(
  readFileSync(new URL('../tools/score-studio/studio/sectionOrder.json', import.meta.url), 'utf8'),
);
const CONTAINER = {
  id: 'box',
  defaultOrder: ['a', 'b', 'c'],
};
const NAMES = ['a', 'b', 'c'];

function buildContainer(dom, keys = NAMES)
{
  const box = dom.document.createElement('div');
  box.id = 'box';
  const fixed = dom.document.createElement('p');
  box.append(fixed);
  for (const key of keys)
  {
    const section = dom.document.createElement('details');
    section.setAttribute('data-section', key);
    const head = dom.document.createElement('summary');
    head.className = 'section-head';
    const title = dom.document.createElement('h3');
    title.textContent = key.toUpperCase();
    const button = dom.document.createElement('button');
    head.append(title, button);
    section.append(head);
    box.append(section);
  }
  dom.document.body.append(box);
  return box;
}

const namesIn = (box) => SectionsOf(box).map(SectionName);

test('the saved order comes first, then the default; unknown names are dropped', () =>
{
  assert.deepEqual(OrderedNames(CONTAINER, ['c', 'a'], NAMES), ['c', 'a', 'b']);
  assert.deepEqual(OrderedNames(CONTAINER, undefined, NAMES), NAMES);
  assert.deepEqual(OrderedNames(CONTAINER, ['gone', 'b'], NAMES), ['b', 'a', 'c']);
  assert.deepEqual(OrderedNames(CONTAINER, ['b'], ['a', 'b', 'c', 'new']), ['b', 'a', 'c', 'new']);
});

test('an order put in place keeps the other parts of the pane where they were', () =>
{
  withKitDom((dom) =>
  {
    const box = buildContainer(dom);
    PlaceInOrder(box, ['c', 'a', 'b']);
    assert.deepEqual(namesIn(box), ['c', 'a', 'b']);
    assert.equal(box.children[0].tagName, 'P', 'the paragraph stays first');
  });
});

test('a reorder is saved as names and brings the same order back on a fresh page', () =>
{
  let saved = null;
  withKitDom((dom) =>
  {
    const box = buildContainer(dom);
    const [first, , third] = SectionsOf(box);
    MoveSection(third, first, false);
    saved = namesIn(box);
    assert.deepEqual(saved, ['c', 'a', 'b']);
  });
  withKitDom((dom) =>
  {
    const box = buildContainer(dom);
    PlaceInOrder(box, OrderedNames(CONTAINER, saved, namesIn(box)));
    assert.deepEqual(namesIn(box), ['c', 'a', 'b']);
  });
});

test('MoveSection puts a section before or after another, and never on itself', () =>
{
  withKitDom((dom) =>
  {
    const box = buildContainer(dom);
    const [a, b, c] = SectionsOf(box);
    MoveSection(a, c, true);
    assert.deepEqual(namesIn(box), ['b', 'c', 'a']);
    MoveSection(a, b, false);
    assert.deepEqual(namesIn(box), ['a', 'b', 'c']);
    MoveSection(b, b, true);
    assert.deepEqual(namesIn(box), ['a', 'b', 'c']);
  });
});

function transfer(dropEffect = 'none')
{
  const store = new Map();
  return {
    setData: (type, value) => store.set(type, value),
    setDragImage() {},
    dropEffect,
    store,
  };
}

function dragEvent(dom, type, target, extra = {})
{
  return new dom.Event(type, {
    bubbles: true,
    target,
    dataTransfer: transfer(),
    clientX: 5,
    clientY: 5,
    ...extra,
  });
}

function wired(dom)
{
  const box = buildContainer(dom);
  const changes = [];
  const keys = [];
  WireSectionDrag(CONTAINER, {
    changed: (container) => changes.push(container.id),
    moveByKey: (grip, direction) => keys.push(direction),
  });
  return { box, changes, keys };
}

test('every header gets a grip and is a drag source', () =>
{
  withKitDom((dom) =>
  {
    const { box } = wired(dom);
    for (const section of SectionsOf(box))
    {
      const head = section.querySelector('summary');
      assert.ok(head.querySelector('.section-grip'));
    }
    const [first] = SectionsOf(box);
    assert.equal(first.querySelectorAll('.section-grip').length, 1);
  });
});

test('a press on the header drags it, a press on its own button does not', () =>
{
  withKitDom((dom) =>
  {
    const { box } = wired(dom);
    const head = SectionsOf(box)[0].querySelector('summary');
    head.dispatchEvent(dragEvent(dom, 'pointerdown', head.querySelector('h3')));
    assert.equal(head.draggable, true);
    head.dispatchEvent(dragEvent(dom, 'pointerdown', head.querySelector('button')));
    assert.equal(head.draggable, false);
  });
});

test('dragging a header over another section and dropping reorders and reports it', () =>
{
  withKitDom((dom) =>
  {
    const { box, changes } = wired(dom);
    const [a, , c] = SectionsOf(box);
    const head = a.querySelector('summary');
    const start = dragEvent(dom, 'dragstart', head);
    head.dispatchEvent(start);
    assert.equal(a.classList.contains('is-dragging-section'), true);
    assert.equal(start.dataTransfer.store.get(CONFIG.dragType), 'a');
    c.getBoundingClientRect = () => ({ left: 0, top: 100, width: 100, height: 40 });
    box.dispatchEvent(dragEvent(dom, 'dragover', c, { clientY: 130 }));
    assert.equal(c.classList.contains('drop-after'), true);
    box.dispatchEvent(dragEvent(dom, 'drop', c, { clientY: 130 }));
    assert.deepEqual(namesIn(box), ['b', 'c', 'a']);
    assert.deepEqual(changes, ['box']);
    assert.equal(c.classList.contains('drop-after'), false);
    head.dispatchEvent(dragEvent(dom, 'dragend', head, { dataTransfer: transfer('move') }));
    assert.equal(a.classList.contains('is-dragging-section'), false);
  });
});

function tearOffEvents(dom)
{
  const events = [];
  dom.document.addEventListener(CONFIG.tearOffEvent, (event) => events.push(event.detail));
  return events;
}

test('a drag that ends outside the container, accepted by nothing, asks for a pane', () =>
{
  withKitDom((dom) =>
  {
    const { box } = wired(dom);
    const events = tearOffEvents(dom);
    box.box = {
      left: 0,
      top: 0,
      width: 200,
      height: 300,
    };
    const [a] = SectionsOf(box);
    const head = a.querySelector('summary');
    head.dispatchEvent(dragEvent(dom, 'dragstart', head));
    head.dispatchEvent(dragEvent(dom, 'dragend', head, { clientX: 700, clientY: 120 }));
    assert.deepEqual(events, [{ section: a, x: 700, y: 120 }]);
  });
});

test('a drop inside, an accepted drop and a cancelled drag ask for nothing', () =>
{
  withKitDom((dom) =>
  {
    const { box } = wired(dom);
    const events = tearOffEvents(dom);
    box.box = {
      left: 0,
      top: 0,
      width: 200,
      height: 300,
    };
    const head = SectionsOf(box)[0].querySelector('summary');
    head.dispatchEvent(dragEvent(dom, 'dragstart', head));
    head.dispatchEvent(dragEvent(dom, 'dragend', head, { clientX: 50, clientY: 50 }));
    head.dispatchEvent(dragEvent(dom, 'dragend', head, {
      clientX: 700,
      clientY: 120,
      dataTransfer: transfer('move'),
    }));
    head.dispatchEvent(dragEvent(dom, 'dragend', head, { clientX: 0, clientY: 0 }));
    assert.deepEqual(events, []);
  });
});

test('Alt+Down and Alt+Up on a grip ask for a move, and a plain arrow does not', () =>
{
  withKitDom((dom) =>
  {
    const { box, keys } = wired(dom);
    const grip = SectionsOf(box)[0].querySelector('.section-grip');
    const press = (key, altKey) => grip.dispatchEvent(new dom.Event('keydown', {
      key,
      altKey,
      bubbles: true,
      cancelable: true,
    }));
    press('ArrowDown', true);
    press('ArrowUp', true);
    press('ArrowDown', false);
    assert.deepEqual(keys, [1, -1]);
  });
});

test('Properties, Art and Sandbox sections all have a container to reorder in', () =>
{
  const ids = CONFIG.containers.map((container) => container.id);
  assert.deepEqual(ids, [
    'card-inspector',
    'item-inspector-pane',
    'sandbox-arena',
    'art-preview-pane',
  ]);
  for (const container of CONFIG.containers)
  {
    assert.ok(container.id);
    assert.ok(container.defaultOrder.length >= 2);
  }
});
