// The workspace panels' drag: where a pointer over a guide or the compass drops, the snap
// maths of floating windows, and the share maths of the splitters. Pure parts, no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import dragConfig from '../tools/score-studio/studio/workspace/config/panelsDrag.json' with { type: 'json' };
import {
    CompassCenter,
    CompassDrop,
    CompassParts,
    EdgeGuides,
    FloatPreviewBox,
    FloatRectAt,
    FloatSizeOf,
    HalfBox,
    PointInBox,
    WellDrop,
    WellGuides,
    WellStripDrop,
    ZoneBox,
} from '../tools/score-studio/studio/workspace/panels/panelsDragTargets.js';
import { withKitDom } from './helpers/dom.mjs';
import {
    InstallFloats,
    StoreFloatSize,
} from '../tools/score-studio/studio/workspace/panels/panelsFloat.js';
import {
    InstallSplitters,
    IsFlexiblePane,
    PairGeometry,
    ShareBadgeText,
    SizeBadgeText,
    SplitterPairs,
    ZoneSizeFromPointer,
} from '../tools/score-studio/studio/workspace/panels/panelsSplitters.js';
import { PanelsHooks, RunPanelsHook } from '../tools/score-studio/studio/workspace/panels/panelsHooks.js';
import { SnapShare, SnapZoneSize, StoredZoneSize } from '../tools/score-studio/studio/workspace/panels/panelsSizing.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import { MoveTo } from '../tools/score-studio/studio/workspace/panels/panelsModelMove.js';
import { DefaultPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { ZoneFitConfig } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';

const BODY = {
    left: 0,
    top: 40,
    width: 1200,
    height: 700,
};
const FRAME = {
    left: 0,
    top: 0,
    width: 1280,
    height: 800,
};
const SIZES = {
    left: 440,
    right: 440,
    bottom: 0.36,
};
const FLOAT_SIZE = { w: 380, h: 320 };
const NO_ZOOM = 1;
const { guides } = dragConfig;

function centreOf(guide)
{
    return {
        x: guide.left + guides.size / 2,
        y: guide.top + guides.size / 2,
    };
}

test('the edge guides sit inset from the body and name their dock', () =>
{
    const [left, right, bottom] = EdgeGuides(BODY);
    assert.deepEqual(left.data, { zone: 'left' });
    assert.deepEqual(right.data, { zone: 'right' });
    assert.deepEqual(bottom.data, { zone: 'bottom' });
    assert.equal(left.left, BODY.left + guides.edgeInset);
    assert.equal(right.left, BODY.left + BODY.width - guides.size - guides.edgeInset);
    assert.equal(left.top, BODY.top + BODY.height / 2 - guides.size / 2);
    assert.equal(bottom.top, BODY.top + BODY.height - guides.size - guides.edgeInset);
});

test('a pointer over an edge guide resolves to that dock and previews its box', () =>
{
    const guidesByZone = EdgeGuides(BODY);
    const bottom = guidesByZone[2];
    const point = centreOf(bottom);
    assert.equal(PointInBox({ ...bottom, width: guides.size, height: guides.size }, point.x, point.y), true);
    assert.equal(PointInBox({ ...bottom, width: guides.size, height: guides.size }, 0, 0), false);
    const box = ZoneBox(bottom.data.zone, BODY, SIZES, null);
    assert.equal(box.height, BODY.height * SIZES.bottom);
    assert.equal(box.top + box.height, BODY.top + BODY.height);
    const right = ZoneBox('right', BODY, SIZES, null);
    assert.equal(right.left, BODY.width - SIZES.right);
    assert.equal(right.width, SIZES.right);
    const gridBox = { left: 5 };
    assert.equal(ZoneBox('center', BODY, SIZES, gridBox), gridBox);
});

test('an edge guide drop moves the pane into that dock through the model', () =>
{
    const panels = DefaultPanels();
    MoveTo(panels, 'P', { type: 'zone', zone: 'left' });
    assert.ok(panels.zones.left.includes('P'));
    assert.ok(!panels.zones.right.includes('P'));
});

test('HalfBox gives the side, the whole box and nothing else', () =>
{
    const box = {
        left: 100,
        top: 50,
        width: 200,
        height: 100,
    };
    assert.deepEqual(HalfBox(box, 'center'), box);
    assert.deepEqual(HalfBox(box, 'right'), {
        left: 200,
        top: 50,
        width: 100,
        height: 100,
    });
    assert.deepEqual(HalfBox(box, 'top'), {
        left: 100,
        top: 50,
        width: 200,
        height: 50,
    });
    assert.deepEqual(HalfBox(box, 'bottom'), {
        left: 100,
        top: 100,
        width: 200,
        height: 50,
    });
});

test('the compass offers only what the hovered pane allows, in the mockup order', () =>
{
    const center = {
        left: 200,
        top: 100,
    };
    const all = {
        owner: true,
        split: true,
        inside: true,
        tab: true,
    };
    const vertical = CompassParts(center, false, all);
    assert.deepEqual(vertical.map((part) => part.where), [
        'before',
        'after',
        'split:left',
        'split:right',
        'inside',
        'tab',
    ]);
    assert.deepEqual([vertical[0].left, vertical[0].top], [200, 64]);
    assert.deepEqual([vertical[1].left, vertical[1].top], [200, 136]);
    assert.deepEqual([vertical[4].left, vertical[4].top], [164, 64]);
    const horizontal = CompassParts(center, true, all);
    assert.deepEqual(horizontal.slice(0, 4).map((part) => part.where), [
        'before',
        'after',
        'split:top',
        'split:bottom',
    ]);
    assert.deepEqual([horizontal[0].left, horizontal[0].top], [164, 100]);
    const none = CompassParts(center, false, {
        owner: false,
        split: false,
        inside: false,
        tab: false,
    });
    assert.deepEqual(none, []);
    const tabOnly = CompassParts(center, false, { tab: true });
    assert.deepEqual(tabOnly.map((part) => part.where), ['tab']);
});

test('the compass sits over the pane, and inside a well near its left side', () =>
{
    const box = {
        left: 0,
        top: 0,
        width: 400,
        height: 600,
    };
    assert.deepEqual(CompassCenter(box, false), { left: 184, top: 84 });
    assert.deepEqual(CompassCenter(box, true), { left: 88, top: 84 });
    const wide = { ...box, width: 2000 };
    assert.equal(CompassCenter(wide, true).left, guides.wellCompassMax);
    const short = { ...box, height: 100 };
    assert.equal(CompassCenter(short, false).top, 34);
});

test('a compass pick before or after a pane lands in its stack at the right slot', () =>
{
    const owner = {
        key: 'P',
        list: ['D', 'X', 'F'],
    };
    const box = {
        left: 0,
        top: 0,
        width: 300,
        height: 200,
    };
    const boxes = { node: box, body: box };
    const before = CompassDrop({ where: 'before', targetId: 'F' }, 'X', owner, 'y', boxes);
    assert.deepEqual(before.target, { type: 'stack', stack: 'P', slot: 1 });
    assert.deepEqual(before.preview, HalfBox(box, 'top'));
    const after = CompassDrop({ where: 'after', targetId: 'D' }, 'X', owner, 'y', boxes);
    assert.deepEqual(after.target, { type: 'stack', stack: 'P', slot: 1 });
    assert.deepEqual(after.preview, HalfBox(box, 'bottom'));
    const across = CompassDrop({ where: 'after', targetId: 'D' }, 'X', owner, 'x', boxes);
    assert.deepEqual(across.preview, HalfBox(box, 'right'));
    const first = CompassDrop({ where: 'before', targetId: 'D' }, 'X', owner, 'x', boxes);
    assert.deepEqual(first.target.slot, 0);
    assert.deepEqual(first.preview, HalfBox(box, 'left'));
});

test('a compass pick to split, join or go inside names the model target', () =>
{
    const box = {
        left: 10,
        top: 10,
        width: 100,
        height: 80,
    };
    const body = {
        left: 10,
        top: 30,
        width: 100,
        height: 60,
    };
    const boxes = { node: box, body };
    const owner = {
        key: 'zone:right',
        list: ['P'],
    };
    const split = CompassDrop({ where: 'split:left', targetId: 'P' }, 'J', owner, 'y', boxes);
    assert.deepEqual(split.target, { type: 'split', node: 'P', side: 'left' });
    assert.deepEqual(split.preview, HalfBox(box, 'left'));
    const tab = CompassDrop({ where: 'tab', targetId: 'P' }, 'J', owner, 'y', boxes);
    assert.deepEqual(tab.target, { type: 'tab', node: 'P' });
    assert.deepEqual(tab.preview, box);
    const inside = CompassDrop({ where: 'inside', targetId: 'P' }, 'J', owner, 'y', boxes);
    assert.deepEqual(inside.target, { type: 'stack', stack: 'P', slot: 99 });
    assert.deepEqual(inside.preview, body);
});

test('every compass drop is accepted by the model', () =>
{
    const wheres = ['before', 'after', 'split:left', 'split:bottom', 'tab', 'inside'];
    wheres.forEach((where) =>
    {
        const panels = DefaultPanels();
        const owner = {
            key: 'zone:right',
            list: panels.zones.right,
        };
        const boxes = {
            node: { left: 0, top: 0, width: 10, height: 10 },
            body: { left: 0, top: 0, width: 10, height: 10 },
        };
        const { target } = CompassDrop({ where, targetId: 'P' }, 'L', owner, 'y', boxes);
        MoveTo(panels, 'L', target);
        const placed = JSON.stringify(panels);
        assert.ok(placed.includes('"L"'), `${where} keeps the pane placed`);
    });
});

test('well guides surround the group centre and resolve to the well targets', () =>
{
    const group = {
        left: 100,
        top: 100,
        width: 400,
        height: 300,
    };
    const wellGuides = WellGuides(group, 'g1');
    assert.deepEqual(wellGuides.map((guide) => guide.data.well), [
        'center',
        'left',
        'right',
        'top',
        'bottom',
    ]);
    const [center, left, , top] = wellGuides;
    assert.deepEqual([center.left, center.top], [284, 234]);
    assert.equal(left.left, center.left - guides.wellStep);
    assert.equal(top.top, center.top - guides.wellStep);
    assert.equal(center.data.wellgroup, 'g1');
    assert.deepEqual(WellDrop('center', 'g1'), { type: 'well', group: 'g1' });
    assert.deepEqual(WellDrop('left', 'g1'), { type: 'wellSplit', side: 'left', group: 'g1' });
});

test('a drop on a well strip takes the slot of the tab the pointer is before', () =>
{
    const strip = {
        left: 0,
        top: 10,
        width: 400,
        height: 24,
    };
    const tabs = [
        { left: 0, width: 100 },
        { left: 100, width: 100 },
        { left: 200, width: 100 },
    ];
    assert.equal(WellStripDrop(tabs, strip, 20).slot, 0);
    assert.equal(WellStripDrop(tabs, strip, 120).slot, 1);
    assert.equal(WellStripDrop(tabs, strip, 160).slot, 2);
    const end = WellStripDrop(tabs, strip, 380);
    assert.equal(end.slot, 3);
    assert.deepEqual(end.line, {
        left: 299,
        top: 10,
        width: 3,
        height: 24,
    });
    assert.equal(WellStripDrop([], strip, 5).line.left, -1);
});

test('a floating window centres on the pointer, snaps to the grid and stays in the frame', () =>
{
    const fit = ZoneFitConfig.float;
    const middle = FloatRectAt({ x: 640, y: 400 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.deepEqual(middle, {
        x: 448,
        y: 384,
        w: 380,
        h: 320,
    });
    assert.equal(middle.x % fit.snapPx, 0);
    const corner = FloatRectAt({ x: -500, y: -500 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.deepEqual([corner.x, corner.y], [0, 0]);
    const far = FloatRectAt({ x: 5000, y: 5000 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.deepEqual([far.x, far.y], [FRAME.width - 380, FRAME.height - 320]);
});

test('a floating window is pulled to the edges within the edge snap distance', () =>
{
    const fit = ZoneFitConfig.float;
    const nearLeft = FloatRectAt({ x: 190 + 12, y: 300 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.equal(nearLeft.x, 0);
    const nearRight = FloatRectAt({ x: 1280 - 190 - 10, y: 300 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.equal(nearRight.x, FRAME.width - 380);
    const nearBottom = FloatRectAt({ x: 640, y: 800 - 160 - 10 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.equal(nearBottom.y, FRAME.height - 320);
    const clear = FloatRectAt({ x: 640, y: 100 }, FRAME, NO_ZOOM, FLOAT_SIZE, fit);
    assert.ok(clear.y > 0 && clear.y < FRAME.height - 320);
});

test('a zoomed frame measures the float in layout px and previews it in screen px', () =>
{
    const fit = ZoneFitConfig.float;
    const zoom = 2;
    const shown = {
        left: 10,
        top: 20,
        width: 2560,
        height: 1600,
    };
    const rect = FloatRectAt({ x: 10 + 1280, y: 20 + 800 }, shown, zoom, FLOAT_SIZE, fit);
    assert.equal(rect.x, 448);
    assert.equal(rect.y, 384);
    assert.deepEqual(FloatPreviewBox(shown, rect, zoom), {
        left: 10 + 448 * 2,
        top: 20 + 384 * 2,
        width: 760,
        height: 640,
    });
});

test('a pane floats at its own size, or the default float size', () =>
{
    assert.deepEqual(FloatSizeOf({ J: { x: 1, y: 2, w: 500, h: 400 } }, 'J'), { w: 500, h: 400 });
    assert.deepEqual(FloatSizeOf({}, 'J'), { w: ZoneFitConfig.float.width, h: ZoneFitConfig.float.height });
});

test('a float drop moves the pane out of its dock through the model', () =>
{
    const panels = DefaultPanels();
    const rect = {
        x: 32,
        y: 64,
        w: 380,
        h: 320,
    };
    MoveTo(panels, 'L', { type: 'float', rect });
    assert.deepEqual(panels.floats.L, rect);
    assert.ok(!panels.zones.bottom.includes('L'));
});

const NOT_FOLDED = () => false;

test('only panes that share space get a splitter between them', () =>
{
    const folded = (key) => key === 'node:B';
    assert.equal(IsFlexiblePane('A', NOT_FOLDED), true);
    assert.equal(IsFlexiblePane('B', folded), false);
    assert.equal(IsFlexiblePane('H', NOT_FOLDED), false);
    assert.equal(IsFlexiblePane('E3', NOT_FOLDED), false);
    assert.deepEqual(SplitterPairs(['A', 'C', 'D'], NOT_FOLDED), [
        { index: 1, before: 'A', after: 'C' },
        { index: 2, before: 'C', after: 'D' },
    ]);
    assert.deepEqual(SplitterPairs(['A', 'B', 'C', 'H', 'D'], folded), []);
    assert.deepEqual(SplitterPairs(['A'], NOT_FOLDED), []);
});

test('a pair of neighbours measures along its axis', () =>
{
    const first = { left: 10, top: 20, width: 100, height: 200 };
    const second = { left: 110, top: 220, width: 150, height: 300 };
    assert.deepEqual(PairGeometry('y', first, second), { start: 20, total: 500 });
    assert.deepEqual(PairGeometry('x', first, second), { start: 10, total: 250 });
});

test('a splitter share snaps to quarters, thirds and half and keeps the minimum pane', () =>
{
    const fit = ZoneFitConfig.stackFit;
    assert.deepEqual(SnapShare(300, 100, 400), { share: 0.5, snapped: true });
    assert.deepEqual(SnapShare(100 + 400 / 3 + 4, 100, 400).snapped, true);
    const loose = SnapShare(250, 100, 400);
    assert.deepEqual(loose, { share: 0.375, snapped: false });
    const floor = SnapShare(0, 100, 400);
    assert.equal(floor.share, fit.minPx / 400);
    const ceiling = SnapShare(9000, 100, 400);
    assert.equal(ceiling.share, 1 - fit.minPx / 400);
    assert.equal(ShareBadgeText({ share: 0.25, snapped: true }), '25% · snap');
    assert.equal(ShareBadgeText(loose), '38%');
});

test('a dock edge measures from its own edge and snaps to the set sizes', () =>
{
    const fit = ZoneFitConfig.zoneFit;
    const box = { left: 0, top: 40, width: 1200, height: 700 };
    assert.equal(ZoneSizeFromPointer('left', { x: 450, y: 0 }, box, 1), 450);
    assert.equal(ZoneSizeFromPointer('right', { x: 700, y: 0 }, box, 1), 500);
    assert.equal(ZoneSizeFromPointer('bottom', { x: 0, y: 500 }, box, 2), 120);
    const snapped = SnapZoneSize('left', 450, box, fit);
    assert.equal(snapped.size, 440);
    assert.equal(snapped.snapped, true);
    assert.equal(snapped.collapse, false);
    assert.equal(StoredZoneSize('left', snapped), 440);
    const loose = SnapZoneSize('left', 400, box, fit);
    assert.equal(loose.size, 400);
    assert.equal(loose.snapped, false);
    const small = SnapZoneSize('right', 100, box, fit);
    assert.equal(small.collapse, true);
    const bottom = SnapZoneSize('bottom', 0.36 * box.height, box, fit);
    assert.equal(StoredZoneSize('bottom', bottom), 0.36);
    assert.equal(SizeBadgeText(snapped), '440px · snap');
    assert.equal(SizeBadgeText(small), 'Release to auto-hide');
});

function drawnElement(dom, className, node)
{
    const element = dom.document.createElement('div');
    element.className = className;
    if (node)
    {
        element.dataset.node = node;
    }
    return element;
}

function pointerEvent(dom, type, extra)
{
    return new dom.Event(type, {
        button: 0,
        preventDefault() {},
        stopPropagation() {},
        ...extra,
    });
}

function linkSiblings(first, handle, second)
{
    Object.defineProperty(handle, 'previousElementSibling', { value: first });
    Object.defineProperty(handle, 'nextElementSibling', { value: second });
}

test('a drawn zone gets a splitter between flexible panes and one on its inner edge', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        const zone = drawnElement(dom, 'zone');
        const strip = drawnElement(dom, 'tab-strip');
        zone.append(drawnElement(dom, 'node', 'P'), drawnElement(dom, 'node', 'M'), strip);
        RunPanelsHook(PanelsHooks.zoneDrawn, zone, 'right');
        const classes = zone.children.map((child) => child.className);
        assert.deepEqual(classes, [
            'node',
            'stack-splitter axis-y',
            'node',
            'zone-splitter right',
            'tab-strip',
        ]);
        remove();
        const again = drawnElement(dom, 'zone');
        RunPanelsHook(PanelsHooks.zoneDrawn, again, 'right');
        assert.equal(again.children.length, 0);
    });
});

test('an auto-hidden or empty zone gets no handles', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        const hidden = drawnElement(dom, 'zone auto-hidden');
        RunPanelsHook(PanelsHooks.zoneDrawn, hidden, 'right');
        const empty = drawnElement(dom, 'zone');
        RunPanelsHook(PanelsHooks.zoneDrawn, empty, 'left');
        assert.equal(hidden.children.length + empty.children.length, 0);
        remove();
    });
});

test('the bottom dock lays its splitters across', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        const zone = drawnElement(dom, 'zone');
        zone.append(drawnElement(dom, 'node', 'L'), drawnElement(dom, 'node', 'Y'));
        RunPanelsHook(PanelsHooks.zoneDrawn, zone, 'bottom');
        assert.equal(zone.children[1].className, 'stack-splitter axis-x');
        remove();
    });
});

test('dragging a stack splitter stores the snapped share and double-click evens it', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        const zone = drawnElement(dom, 'zone');
        const first = drawnElement(dom, 'node', 'P');
        const second = drawnElement(dom, 'node', 'M');
        first.box = { left: 0, top: 0, width: 400, height: 300 };
        second.box = { left: 0, top: 300, width: 400, height: 300 };
        zone.append(first, second);
        RunPanelsHook(PanelsHooks.zoneDrawn, zone, 'right');
        const handle = zone.children[1];
        linkSiblings(first, handle, second);
        handle.dispatchEvent(pointerEvent(dom, 'pointerdown', { clientY: 300 }));
        dom.document.dispatchEvent(pointerEvent(dom, 'pointermove', { clientY: 150 }));
        assert.equal(first.style.flexGrow, '0.5');
        assert.equal(handle.querySelector('.snap-badge').textContent, '25% · snap');
        assert.equal(handle.classList.contains('snapped'), true);
        dom.document.dispatchEvent(pointerEvent(dom, 'pointerup', {}));
        assert.deepEqual(
            [store.GetPanels().flex.P, store.GetPanels().flex.M],
            [0.5, 1.5],
        );
        assert.equal(handle.classList.contains('dragging'), false);
        handle.dispatchEvent(pointerEvent(dom, 'dblclick', {}));
        assert.deepEqual([store.GetPanels().flex.P, store.GetPanels().flex.M], [1, 1]);
        remove();
    });
});

test('dragging a dock edge snaps its size, and dragging it small auto-hides the dock', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        const body = drawnElement(dom, 'body');
        body.id = 'body';
        body.box = { left: 0, top: 40, width: 1200, height: 700 };
        dom.document.body.append(body);
        const zone = drawnElement(dom, 'zone');
        RunPanelsHook(PanelsHooks.zoneDrawn, zone, 'right');
        const handle = zone.children[0];
        handle.dispatchEvent(pointerEvent(dom, 'pointerdown', { clientX: 760 }));
        dom.document.dispatchEvent(pointerEvent(dom, 'pointermove', { clientX: 760 }));
        assert.equal(body.style['--zr'], '440px');
        dom.document.dispatchEvent(pointerEvent(dom, 'pointerup', {}));
        assert.equal(store.GetPanels().sizes.right, 440);
        handle.dispatchEvent(pointerEvent(dom, 'pointerdown', { clientX: 1100 }));
        dom.document.dispatchEvent(pointerEvent(dom, 'pointermove', { clientX: 1100 }));
        assert.equal(handle.classList.contains('will-collapse'), true);
        assert.equal(body.style['--zr'], `${ZoneFitConfig.zoneFit.tabStripPx}px`);
        dom.document.dispatchEvent(pointerEvent(dom, 'pointerup', {}));
        assert.equal(store.GetPanels().autoHide.right, true);
        assert.equal(store.GetPanels().sizes.right, 440);
        remove();
    });
});

test('a split well gets a splitter between its groups that stores their shares', () =>
{
    withKitDom((dom) =>
    {
        store.ResetPanelsStore();
        const remove = InstallSplitters();
        store.MutatePanels((panels) =>
        {
            MoveTo(panels, 'J', { type: 'wellSplit', side: 'right', group: 'g1' });
        });
        const split = store.GetPanels().well.root;
        assert.equal(split.type, 'split');
        const well = drawnElement(dom, 'well');
        const box = drawnElement(dom, 'well-split dir-row');
        const left = drawnElement(dom, 'well-group');
        const right = drawnElement(dom, 'well-group');
        left.box = { left: 0, top: 0, width: 300, height: 400 };
        right.box = { left: 300, top: 0, width: 300, height: 400 };
        box.append(left, right);
        well.append(box);
        RunPanelsHook(PanelsHooks.wellDrawn, well);
        assert.deepEqual(box.children.map((child) => child.className), [
            'well-group',
            'stack-splitter axis-x',
            'well-group',
        ]);
        const handle = box.children[1];
        linkSiblings(left, handle, right);
        const before = split.sizes[0] + split.sizes[1];
        handle.dispatchEvent(pointerEvent(dom, 'pointerdown', { clientX: 300 }));
        dom.document.dispatchEvent(pointerEvent(dom, 'pointermove', { clientX: 180 }));
        dom.document.dispatchEvent(pointerEvent(dom, 'pointerup', {}));
        const sizes = store.GetPanels().well.root.sizes;
        assert.equal(sizes[0], 0.3 * before);
        assert.equal(sizes[0] + sizes[1], before);
        handle.dispatchEvent(pointerEvent(dom, 'dblclick', {}));
        assert.equal(store.GetPanels().well.root.sizes[0], before / 2);
        remove();
    });
});

function floatedWindow(dom)
{
    store.ResetPanelsStore();
    store.MutatePanels((panels) =>
    {
        MoveTo(panels, 'L', {
            type: 'float',
            rect: { x: 10, y: 20, w: 380, h: 320 },
        });
    });
    const layer = drawnElement(dom, 'floats');
    const other = drawnElement(dom, 'float-win');
    const win = drawnElement(dom, 'float-win');
    const head = drawnElement(dom, 'node-head');
    win.append(head);
    layer.append(win, other);
    return { layer, win, head };
}

function clickEvent(dom)
{
    return new dom.Event('click', { stopPropagation() {} });
}

test('a measured float size is stored quietly, never for a maximized or unknown window', () =>
{
    store.ResetPanelsStore();
    store.MutatePanels((panels) =>
    {
        MoveTo(panels, 'L', { type: 'float', rect: { x: 0, y: 0, w: 380, h: 320 } });
    });
    let told = 0;
    const stop = store.Subscribe(() =>
    {
        told += 1;
    });
    const box = { width: 500.4, height: 410.6 };
    assert.equal(StoreFloatSize(store.GetPanels(), 'L', box, false), true);
    assert.deepEqual(
        [store.GetPanels().floats.L.w, store.GetPanels().floats.L.h],
        [500, 411],
    );
    assert.equal(StoreFloatSize(store.GetPanels(), 'L', box, true), false);
    assert.equal(StoreFloatSize(store.GetPanels(), 'L', { width: 0, height: 0 }, false), false);
    assert.equal(StoreFloatSize(store.GetPanels(), 'X', box, false), false);
    assert.equal(told, 0);
    stop();
});

test('a drawn float gets Full screen and Dock buttons, and rises when pressed', () =>
{
    withKitDom((dom) =>
    {
        const { layer, win, head } = floatedWindow(dom);
        const remove = InstallFloats();
        RunPanelsHook(PanelsHooks.floatDrawn, win, 'L');
        const [full, dock] = head.querySelector('.float-controls').children;
        assert.equal(full.textContent, '⛶');
        assert.equal(full.title, 'Full screen');
        assert.equal(dock.title, 'Dock it back in place');
        win.dispatchEvent(pointerEvent(dom, 'pointerdown', {}));
        assert.equal(layer.children[layer.children.length - 1], win);
        remove();
    });
});

test('Full screen toggles the stored maximized window and marks the window', () =>
{
    withKitDom((dom) =>
    {
        const { win, head } = floatedWindow(dom);
        const remove = InstallFloats();
        RunPanelsHook(PanelsHooks.floatDrawn, win, 'L');
        head.querySelector('.float-controls').children[0].dispatchEvent(clickEvent(dom));
        assert.equal(store.GetFloatMax(), 'L');
        const again = drawnElement(dom, 'float-win');
        const againHead = drawnElement(dom, 'node-head');
        again.append(againHead);
        RunPanelsHook(PanelsHooks.floatDrawn, again, 'L');
        const restore = againHead.querySelector('.float-controls').children[0];
        assert.equal(restore.textContent, '❐');
        assert.equal(again.classList.contains('maximized'), true);
        restore.dispatchEvent(clickEvent(dom));
        assert.equal(store.GetFloatMax(), null);
        remove();
    });
});

test('Dock sends a floating pane back to its home and clears its full screen', () =>
{
    withKitDom((dom) =>
    {
        const { win, head } = floatedWindow(dom);
        const remove = InstallFloats();
        store.SetFloatMax('L');
        RunPanelsHook(PanelsHooks.floatDrawn, win, 'L');
        head.querySelector('.float-controls').children[1].dispatchEvent(clickEvent(dom));
        assert.equal(store.GetFloatMax(), null);
        assert.ok(!('L' in store.GetPanels().floats));
        assert.ok(store.GetPanels().zones.bottom.includes('L'));
        remove();
    });
});

test('a float window resize writes the new size into the stored float', () =>
{
    withKitDom((dom) =>
    {
        const observers = [];
        globalThis.ResizeObserver = class
        {
            constructor(callback)
            {
                observers.push(callback);
            }

            observe() {}
        };
        try
        {
            const { win } = floatedWindow(dom);
            const remove = InstallFloats();
            RunPanelsHook(PanelsHooks.floatDrawn, win, 'L');
            win.box = { left: 0, top: 0, width: 600, height: 450 };
            observers[0]();
            assert.deepEqual(
                [store.GetPanels().floats.L.w, store.GetPanels().floats.L.h],
                [600, 450],
            );
            remove();
        }
        finally
        {
            delete globalThis.ResizeObserver;
        }
    });
});
