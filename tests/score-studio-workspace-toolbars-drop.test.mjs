// Where a dragged toolbar lands: the pointer over measured boxes gives a MoveToolbar target.
import assert from 'node:assert/strict';
import test from 'node:test';

const drop = await import('../tools/score-studio/studio/workspace/toolbars/toolbarsDropTarget.js');
const model = await import('../tools/score-studio/studio/workspace/toolbars/toolbarsModel.js');
const rowB = (await import('../tools/score-studio/studio/workspace/config/rowB.json', { with: { type: 'json' } })).default;

const { newRowBandPx, edgeBandPx } = rowB.toolbars.drag;
const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const bar = (id, left, top, right, bottom) => ({ id, rect: box(left, top, right, bottom) });
const FRAME = box(0, 0, 1000, 700);
const NO_TRAY = { rect: box(0, 0, 0, 0), vertical: false, rows: [] };
const TOP_ROWS = [
    { rect: box(10, 50, 900, 78), bars: [bar('a', 10, 50, 100, 78), bar('b', 110, 50, 200, 78)] },
    { rect: box(10, 84, 900, 112), bars: [bar('c', 10, 84, 100, 112)] },
];
const LEFT_ROWS = [
    { rect: box(6, 130, 80, 400), bars: [bar('d', 6, 130, 80, 200), bar('e', 6, 210, 80, 300)] },
];

function numbered(rows)
{
    return rows.map((row, index) => ({
        ...row,
        row: index,
        bars: row.bars.map((item, slot) => ({ ...item, index: slot })),
    }));
}

function geometry(overrides = {})
{
    return {
        frame: FRAME,
        grab: { x: 5, y: 7 },
        size: { width: 100, height: 30 },
        edges: {
            top: { rect: box(0, 42, 1000, 120), vertical: false, rows: numbered(TOP_ROWS) },
            bottom: { ...NO_TRAY },
            left: { rect: box(0, 120, 86, 500), vertical: true, rows: numbered(LEFT_ROWS) },
            right: { ...NO_TRAY, vertical: true },
        },
        paneHeads: [
            { paneId: 'P', rect: box(700, 200, 990, 260), bars: [{ ...bar('f', 705, 230, 800, 258), index: 0 }] },
        ],
        ...overrides,
    };
}

const CASES = [
    {
        name: 'a pane head takes the toolbar, indexed by bar midpoints',
        point: { x: 702, y: 205 },
        expect: { kind: 'pane', paneId: 'P', index: 0 },
    },
    {
        name: 'right of a pane head bar',
        point: { x: 900, y: 235 },
        expect: { kind: 'pane', paneId: 'P', index: 1 },
    },
    {
        name: 'inside a top row, before the first bar',
        point: { x: 20, y: 60 },
        expect: { kind: 'edge', edge: 'top', row: 0, index: 0 },
    },
    {
        name: 'inside a top row, between bars',
        point: { x: 105, y: 60 },
        expect: { kind: 'edge', edge: 'top', row: 0, index: 1 },
    },
    {
        name: 'inside a top row, past the last bar',
        point: { x: 500, y: 60 },
        expect: { kind: 'edge', edge: 'top', row: 0, index: 2 },
    },
    {
        name: 'second top row',
        point: { x: 500, y: 100 },
        expect: { kind: 'edge', edge: 'top', row: 1, index: 1 },
    },
    {
        name: 'a left row indexes by y',
        point: { x: 40, y: 250 },
        expect: { kind: 'edge', edge: 'left', row: 0, index: 1 },
    },
    {
        name: 'just above the first top row is a new row 0',
        point: { x: 500, y: 50 - newRowBandPx + 1 },
        expect: { kind: 'newRow', edge: 'top', row: 0 },
    },
    {
        name: 'in the gap between top rows is a new row 1',
        point: { x: 950, y: 81 },
        expect: { kind: 'newRow', edge: 'top', row: 1 },
    },
    {
        name: 'just below the last top row is a new row 2',
        point: { x: 500, y: 112 + newRowBandPx - 1 },
        expect: { kind: 'newRow', edge: 'top', row: 2 },
    },
    {
        name: 'the frame bottom band covers the status bar',
        point: { x: 500, y: FRAME.bottom - 2 },
        expect: { kind: 'newRow', edge: 'bottom', row: 0 },
    },
    {
        name: 'the frame left band opens the left tray after its rows',
        point: { x: 4, y: 600 },
        expect: { kind: 'newRow', edge: 'left', row: 1 },
    },
    {
        name: 'the frame right band on an empty right edge',
        point: { x: FRAME.right - edgeBandPx + 1, y: 400 },
        expect: { kind: 'newRow', edge: 'right', row: 0 },
    },
    {
        name: 'anywhere else floats, minus the grab offset',
        point: { x: 400, y: 400 },
        expect: { kind: 'float', x: 395, y: 393 },
    },
];

CASES.forEach(({ name, point, expect }) =>
{
    test(`drop: ${name}`, () =>
    {
        assert.deepEqual(drop.ResolveToolbarDrop(point, geometry()), expect);
    });
});

test('drop: an empty top tray takes the toolbar as its first row', () =>
{
    const empty = geometry();
    empty.edges.top = { rect: box(0, 42, 1000, 90), vertical: false, rows: [] };
    const target = drop.ResolveToolbarDrop({ x: 500, y: 60 }, empty);
    assert.deepEqual(target, { kind: 'newRow', edge: 'top', row: 0 });
});

test('drop: a float never leaves the frame', () =>
{
    const target = drop.ResolveToolbarDrop({ x: 300, y: 300 }, geometry({ grab: { x: 400, y: 400 } }));
    assert.deepEqual(target, { kind: 'float', x: 0, y: 0 });
    const far = drop.ResolveToolbarDrop({ x: 300, y: 300 }, geometry({ grab: { x: -2000, y: -2000 } }));
    assert.equal(far.x, FRAME.right - 100);
    assert.equal(far.y, FRAME.bottom - 30);
});

test('every resolved target is accepted by MoveToolbar', () =>
{
    const placement = model.DefaultToolbarPlacement();
    CASES.forEach(({ point }) =>
    {
        const target = drop.ResolveToolbarDrop(point, geometry());
        const moved = model.MoveToolbar(placement, 'filter', target);
        assert.equal(model.ToolbarLocation(moved, 'filter') !== null, true);
    });
});

test('the end-of-top-row target', () =>
{
    const placement = model.DefaultToolbarPlacement();
    const target = model.TopEndTarget(placement);
    const moved = model.MoveToolbar(placement, model.ToolbarIds()[0], target);
    assert.equal(moved.top[0].at(-1), model.ToolbarIds()[0]);
    assert.equal(model.TopEndTarget({ ...placement, top: [] }).kind, 'newRow');
});

test('drop: a hidden bar keeps its stored place, so the index is the stored one', () =>
{
    const hidden = geometry();
    hidden.edges.top.rows = [{
        rect: box(10, 50, 900, 78),
        row: 0,
        bars: [{ ...bar('a', 10, 50, 100, 78), index: 0 }, { ...bar('b', 110, 50, 200, 78), index: 2 }],
    }];
    const between = drop.ResolveToolbarDrop({ x: 105, y: 60 }, hidden);
    assert.deepEqual(between, { kind: 'edge', edge: 'top', row: 0, index: 2 });
    const after = drop.ResolveToolbarDrop({ x: 500, y: 60 }, hidden);
    assert.equal(after.index, 3);
});

test('drop: a hidden row keeps its stored place, so new rows use stored numbers', () =>
{
    const hidden = geometry();
    hidden.edges.top.rows = [
        { rect: box(10, 50, 900, 78), row: 0, bars: [{ ...bar('a', 10, 50, 100, 78), index: 0 }] },
        { rect: box(10, 84, 900, 112), row: 2, bars: [{ ...bar('c', 10, 84, 100, 112), index: 0 }] },
    ];
    const gap = drop.ResolveToolbarDrop({ x: 950, y: 81 }, hidden);
    assert.deepEqual(gap, { kind: 'newRow', edge: 'top', row: 2 });
    const below = drop.ResolveToolbarDrop({ x: 500, y: 118 }, hidden);
    assert.deepEqual(below, { kind: 'newRow', edge: 'top', row: 3 });
    const second = drop.ResolveToolbarDrop({ x: 500, y: 100 }, hidden);
    assert.equal(second.row, 2);
});

test('drop: under zoom the float lands in the zoomed frame own pixels', () =>
{
    const ZOOM = 1.25;
    const zoomed = geometry({ zoom: ZOOM });
    const target = drop.ResolveToolbarDrop({ x: 400, y: 400 }, zoomed);
    assert.equal(target.x * ZOOM, 400 - zoomed.grab.x - FRAME.left);
    assert.equal(target.y * ZOOM, 400 - zoomed.grab.y - FRAME.top);
});

const mark = await import('../tools/score-studio/studio/workspace/toolbars/toolbarsDropMark.js');

const MARK_CASES = [
    {
        name: 'an insertion bar between two bars of a top row',
        target: { kind: 'edge', edge: 'top', row: 0, index: 1 },
        kind: 'insert',
        inside: box(100, 50, 110, 78),
    },
    {
        name: 'an insertion bar across a left row',
        target: { kind: 'edge', edge: 'left', row: 0, index: 1 },
        kind: 'insert',
        inside: box(6, 200, 80, 210),
    },
    {
        name: 'a line above the first top row',
        target: { kind: 'newRow', edge: 'top', row: 0 },
        kind: 'line',
        inside: box(0, 40, 1000, 50),
    },
    {
        name: 'a line on an empty bottom edge sits at its anchor',
        target: { kind: 'newRow', edge: 'bottom', row: 0 },
        kind: 'line',
        inside: box(0, 670, 1000, 690),
    },
    {
        name: 'the pane head is highlighted',
        target: { kind: 'pane', paneId: 'P', index: 0 },
        kind: 'pane',
        inside: box(700, 200, 990, 260),
    },
    {
        name: 'a float shows the bar outline at its spot',
        target: { kind: 'float', x: 40, y: 50 },
        kind: 'float',
        inside: box(40, 50, 140, 80),
    },
];

MARK_CASES.forEach(({ name, target, kind, inside }) =>
{
    test(`mark: ${name}`, () =>
    {
        const geo = geometry();
        geo.edges.bottom.anchor = 676;
        const result = mark.ToolbarDropMark(target, geo);
        assert.equal(result.kind, kind);
        const centre = {
            x: result.left + result.width / 2,
            y: result.top + result.height / 2,
        };
        assert.ok(centre.x >= inside.left && centre.x <= inside.right, name);
        assert.ok(centre.y >= inside.top && centre.y <= inside.bottom, name);
    });
});

const SHOWN = { pointerEvents: 'auto', visibility: 'visible', opacity: '1' };
const REACH_CASES = [
    { name: 'a shown head in a shown dock', styles: [SHOWN, SHOWN, SHOWN], expect: true },
    {
        name: 'a head inside a closed auto-hide flyout (see-through, no pointer)',
        styles: [
            { ...SHOWN, pointerEvents: 'none' },
            SHOWN,
            { ...SHOWN, pointerEvents: 'none', opacity: '0' },
            SHOWN,
        ],
        expect: false,
    },
    {
        name: 'a see-through box above the head',
        styles: [SHOWN, { ...SHOWN, opacity: '0' }, SHOWN],
        expect: false,
    },
    { name: 'a hidden head', styles: [{ ...SHOWN, visibility: 'hidden' }, SHOWN], expect: false },
    {
        name: 'a head that takes the pointer again under a box that does not',
        styles: [SHOWN, SHOWN, { ...SHOWN, pointerEvents: 'none' }, SHOWN],
        expect: true,
    },
];

REACH_CASES.forEach(({ name, styles, expect }) =>
{
    test(`reachable pane head: ${name}`, () =>
    {
        assert.equal(drop.IsReachable(styles), expect);
    });
});

// Each region a drop can land in, a point that lands there while it is open, and what that point
// does once measure marks the region unreachable (collapsed, see-through or without the pointer).
const closedEdge = (name, base = geometry()) => ({
    edges: {
        ...base.edges,
        [name]: { ...base.edges[name], reachable: false },
    },
});
const REGION_CASES = [
    {
        name: 'a top tray row (Row B unpinned, peek closed)',
        point: { x: 300, y: 60 },
        open: { kind: 'edge', edge: 'top' },
        closed: closedEdge('top'),
        closedKind: 'float',
    },
    {
        name: 'the top tray beside its rows',
        point: { x: 950, y: 45 },
        open: { kind: 'newRow', edge: 'top' },
        closed: closedEdge('top'),
        closedKind: 'float',
    },
    {
        name: 'the bottom edge band',
        point: { x: 500, y: 690 },
        open: { kind: 'newRow', edge: 'bottom' },
        closed: closedEdge('bottom'),
        closedKind: 'float',
    },
    {
        name: 'a left tray row',
        point: { x: 40, y: 150 },
        open: { kind: 'edge', edge: 'left' },
        closed: closedEdge('left'),
        closedKind: 'float',
    },
    {
        name: 'the right edge band',
        point: { x: 990, y: 400 },
        open: { kind: 'newRow', edge: 'right' },
        closed: closedEdge('right'),
        closedKind: 'float',
    },
    {
        name: 'a pane head (closed auto-hide flyout)',
        point: { x: 702, y: 205 },
        open: { kind: 'pane', paneId: 'P' },
        closed: { paneHeads: geometry().paneHeads.map(head => ({ ...head, reachable: false })) },
        closedKind: 'float',
    },
    {
        name: 'one hidden row in an open tray',
        point: { x: 300, y: 60 },
        open: { kind: 'edge', edge: 'top', row: 0 },
        closed: {
            edges: {
                ...geometry().edges,
                top: {
                    ...geometry().edges.top,
                    rows: geometry().edges.top.rows.map((row, place) => ({
                        ...row,
                        reachable: place !== 0,
                    })),
                },
            },
        },
        closedKind: 'newRow',
    },
];

REGION_CASES.forEach(({ name, point, open, closed, closedKind }) =>
{
    test(`unreachable regions take no drop: ${name}`, () =>
    {
        const whenOpen = drop.ResolveToolbarDrop(point, geometry());
        Object.entries(open).forEach(([key, value]) => assert.equal(whenOpen[key], value));
        const whenClosed = drop.ResolveToolbarDrop(point, geometry(closed));
        assert.equal(whenClosed.kind, closedKind);
        assert.notDeepEqual(whenClosed, whenOpen);
    });
});
