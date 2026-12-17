// The line under a Properties section: the snap rule, dragging it, fitting by double click and
// the heights kept by section name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import {
  SECTION_SIZE,
  SnapSectionHeight,
  WireSectionResizers,
} from '../tools/score-studio/studio/sectionResizer.js';

const NATURAL = 300;
const KEYS = ['basics', 'features'];

test('SECTION_SIZE has a minimum and a snap distance', () =>
{
  assert.ok(SECTION_SIZE.minPx > 0);
  assert.ok(SECTION_SIZE.snapPx > 0);
});

test('a height near the content height snaps back to fitting it', () =>
{
  assert.equal(SnapSectionHeight(NATURAL, NATURAL), null);
  assert.equal(SnapSectionHeight(NATURAL - SECTION_SIZE.snapPx, NATURAL), null);
  assert.equal(SnapSectionHeight(NATURAL + 80, NATURAL), null, 'taller than the content fits');
  const justOutside = NATURAL - SECTION_SIZE.snapPx - 1;
  assert.equal(SnapSectionHeight(justOutside, NATURAL), justOutside);
  assert.equal(SnapSectionHeight(150.4, NATURAL), 150);
});

test('a height is never below the minimum, and a short section has nothing to resize', () =>
{
  assert.equal(SnapSectionHeight(5, NATURAL), SECTION_SIZE.minPx);
  assert.equal(SnapSectionHeight(-40, NATURAL), SECTION_SIZE.minPx);
  assert.equal(SnapSectionHeight(10, SECTION_SIZE.minPx), null);
  assert.equal(SnapSectionHeight(10, 20), null);
});

function memoryStore(initial = {})
{
  const state = { heights: { ...initial } };
  return {
    read: () => ({ ...state.heights }),
    write: (heights) =>
    {
      state.heights = { ...heights };
    },
    state,
  };
}

function buildInspector(dom)
{
  const inspector = dom.document.createElement('div');
  inspector.id = 'card-inspector';
  for (const key of KEYS)
  {
    const section = dom.document.createElement('details');
    section.setAttribute('data-section', key);
    section.append(dom.document.createElement('summary'));
    section.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 300,
      height: section.style.height
        ? parseFloat(section.style.height)
        : NATURAL,
    });
    inspector.append(section);
  }
  dom.document.body.append(inspector);
  return inspector;
}

const lineOf = (inspector, index) => inspector.children[index].querySelector('.section-resizer');
const press = (dom, type, y, target = dom.window) => target.dispatchEvent(
  new dom.Event(type, { bubbles: true, clientX: 10, clientY: y, button: 0 }),
);

function drag(dom, line, fromY, toY)
{
  press(dom, 'pointerdown', fromY, line);
  press(dom, 'pointermove', fromY + 1);
  press(dom, 'pointermove', toY);
  press(dom, 'pointerup', toY);
}

test('every Properties section gets a line, once', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore();
    WireSectionResizers(store);
    WireSectionResizers(store);
    for (const section of inspector.children)
    {
      assert.equal(section.querySelectorAll('.section-resizer').length, 1);
    }
    assert.equal(lineOf(inspector, 0).getAttribute('role'), 'separator');
  });
});

test('dragging the line up gives a fixed height and keeps it by section name', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore();
    WireSectionResizers(store);
    drag(dom, lineOf(inspector, 0), 400, 300);
    assert.equal(inspector.children[0].style.height, '200px');
    assert.equal(inspector.children[0].classList.contains('has-fixed-height'), true);
    assert.deepEqual(store.state.heights, { basics: 200 });
    assert.ok(!inspector.children[1].style.height, 'the other section is untouched');
  });
});

test('dragging back to near the content height fits the content again', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore({ basics: 150 });
    WireSectionResizers(store);
    assert.equal(inspector.children[0].style.height, '150px', 'the saved height is applied');
    drag(dom, lineOf(inspector, 0), 400, 400 + NATURAL - 150 - 5);
    assert.ok(!inspector.children[0].style.height);
    assert.equal(inspector.children[0].classList.contains('has-fixed-height'), false);
    assert.deepEqual(store.state.heights, {});
  });
});

test('dragging below the minimum stops at the minimum', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore();
    WireSectionResizers(store);
    drag(dom, lineOf(inspector, 1), 400, 0);
    assert.equal(inspector.children[1].style.height, `${SECTION_SIZE.minPx}px`);
    assert.deepEqual(store.state.heights, { features: SECTION_SIZE.minPx });
  });
});

test('double-clicking the line fits the content and forgets the height', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore({ basics: 150, features: 90 });
    WireSectionResizers(store);
    lineOf(inspector, 0).dispatchEvent(new dom.Event('dblclick', { bubbles: true }));
    assert.ok(!inspector.children[0].style.height);
    assert.deepEqual(store.state.heights, { features: 90 });
  });
});

test('Escape in the middle of a drag puts the old height back', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    const store = memoryStore({ basics: 150 });
    WireSectionResizers(store);
    const line = lineOf(inspector, 0);
    press(dom, 'pointerdown', 400, line);
    press(dom, 'pointermove', 401);
    press(dom, 'pointermove', 300);
    assert.equal(inspector.children[0].style.height, '50px');
    dom.document.dispatchEvent(new dom.Event('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    }));
    assert.equal(inspector.children[0].style.height, '150px');
    assert.deepEqual(store.state.heights, { basics: 150 });
  });
});

test('a saved height that is not a number is ignored', () =>
{
  withKitDom((dom) =>
  {
    const inspector = buildInspector(dom);
    WireSectionResizers(memoryStore({ basics: 'tall', features: null }));
    assert.ok(!inspector.children[0].style.height);
    assert.ok(!inspector.children[1].style.height);
  });
});
