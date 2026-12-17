// The movable toolbars' placement model: normalizing, moving, locating and the drawn fallback.
import assert from 'node:assert/strict';
import test from 'node:test';

const model = await import('../tools/score-studio/studio/workspace/toolbars/toolbarsModel.js');
const layouts = await import('../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js');
const normalizeModel = await import('../tools/score-studio/studio/workspace/panels/panelsNormalize.js');
const layoutConfig = (await import('../tools/score-studio/studio/workspace/config/layouts.json', { with: { type: 'json' } })).default;

const ids = model.ToolbarIds();
const [first, second, third, fourth, fifth, sixth] = ids;
const EMPTY = { top: [], bottom: [], left: [], right: [], panes: {}, floats: {} };
const placement = (parts) => ({ ...EMPTY, ...parts });

function everyIdOnce(result)
{
    const all = [
        ...result.top.flat(),
        ...result.bottom.flat(),
        ...result.left.flat(),
        ...result.right.flat(),
        ...Object.values(result.panes).flat(),
        ...Object.keys(result.floats),
    ];
    assert.deepEqual([...all].sort(), [...ids].sort());
}

const NORMALIZE_CASES = [
    { name: 'missing shape gives the default', input: undefined, expect: model.DefaultToolbarPlacement() },
    { name: 'array gives the default', input: [], expect: model.DefaultToolbarPlacement() },
    {
        name: 'unknown ids drop, missing ids join the last top row',
        input: placement({ top: [[first, 'nope']] }),
        expect: placement({ top: [[first, ...ids.slice(1)]] }),
    },
    {
        name: 'a repeated id keeps its first place',
        input: placement({ top: [[first, second]], bottom: [[second]] }),
        expect: placement({ top: [[first, second, ...ids.slice(2)]] }),
    },
    {
        name: 'a repeat inside one row keeps only the first',
        input: placement({ top: [[first, second, second]], panes: { P: [third, third] } }),
        expect: placement({ top: [[first, second, ...ids.slice(3)]], panes: { P: [third] } }),
    },
    {
        name: 'empty rows and pane lists drop',
        input: placement({ top: [[], ids], panes: { P: [] } }),
        expect: placement({ top: [ids] }),
    },
    {
        name: 'a float needs finite x and y',
        input: placement({ top: [ids.slice(1)], floats: { [first]: { x: 'a', y: 1 } } }),
        expect: placement({ top: [[...ids.slice(1), first]] }),
    },
    {
        name: 'a good float stays',
        input: placement({ top: [ids.slice(1)], floats: { [first]: { x: 4, y: 5 } } }),
        expect: placement({ top: [ids.slice(1)], floats: { [first]: { x: 4, y: 5 } } }),
    },
    {
        name: 'no top row makes one for the missing ids',
        input: placement({ bottom: [[first]] }),
        expect: placement({ bottom: [[first]], top: [ids.slice(1)] }),
    },
];

NORMALIZE_CASES.forEach(({ name, input, expect }) =>
{
    test(`normalize: ${name}`, () =>
    {
        const result = model.NormalizeToolbarPlacement(input);
        assert.deepEqual(result, expect);
        everyIdOnce(result);
    });
});

test('the default holds every toolbar once', () =>
{
    everyIdOnce(model.DefaultToolbarPlacement());
    assert.deepEqual(model.NormalizeToolbarPlacement(model.DefaultToolbarPlacement()),
        model.DefaultToolbarPlacement());
});

const LOCATION_CASES = [
    { id: first, expect: { kind: 'edge', edge: 'top', row: 0, index: 0 } },
    { id: second, expect: { kind: 'edge', edge: 'top', row: 0, index: 1 } },
];

LOCATION_CASES.forEach(({ id, expect }) =>
{
    test(`location of ${id} in the default`, () =>
    {
        assert.deepEqual(model.ToolbarLocation(model.DefaultToolbarPlacement(), id), expect);
    });
});

test('location finds pane, float and nothing', () =>
{
    const mixed = placement({
        top: [ids.slice(2)],
        panes: { P: [first] },
        floats: { [second]: { x: 7, y: 8 } },
    });
    assert.deepEqual(model.ToolbarLocation(mixed, first), { kind: 'pane', paneId: 'P', index: 0 });
    assert.deepEqual(model.ToolbarLocation(mixed, second), { kind: 'float', x: 7, y: 8 });
    assert.equal(model.ToolbarLocation(mixed, 'nope'), null);
});

const MOVE_CASES = [
    {
        name: 'forward in the same row lands before the slot it named',
        id: first,
        target: { kind: 'edge', edge: 'top', row: 0, index: 3 },
        expect: placement({ top: [[second, third, first, ...ids.slice(3)]] }),
    },
    {
        name: 'backward in the same row',
        id: fourth,
        target: { kind: 'edge', edge: 'top', row: 0, index: 0 },
        expect: placement({ top: [[fourth, first, second, third, fifth, sixth]] }),
    },
    {
        name: 'to the end of the row',
        id: first,
        target: { kind: 'edge', edge: 'top', row: 0, index: ids.length },
        expect: placement({ top: [[...ids.slice(1), first]] }),
    },
    {
        name: 'to a new row below',
        id: third,
        target: { kind: 'newRow', edge: 'top', row: 1 },
        expect: placement({ top: [ids.filter(id => id !== third), [third]] }),
    },
    {
        name: 'to a new row above',
        id: third,
        target: { kind: 'newRow', edge: 'top', row: 0 },
        expect: placement({ top: [[third], ids.filter(id => id !== third)] }),
    },
    {
        name: 'to a bottom edge row',
        id: sixth,
        target: { kind: 'newRow', edge: 'bottom', row: 0 },
        expect: placement({ top: [ids.slice(0, 5)], bottom: [[sixth]] }),
    },
    {
        name: 'to a pane head',
        id: second,
        target: { kind: 'pane', paneId: 'P', index: 0 },
        expect: placement({ top: [ids.filter(id => id !== second)], panes: { P: [second] } }),
    },
    {
        name: 'to a float',
        id: second,
        target: { kind: 'float', x: 10, y: 20 },
        expect: placement({
            top: [ids.filter(id => id !== second)],
            floats: { [second]: { x: 10, y: 20 } },
        }),
    },
];

MOVE_CASES.forEach(({ name, id, target, expect }) =>
{
    test(`move: ${name}`, () =>
    {
        const start = model.DefaultToolbarPlacement();
        const before = JSON.stringify(start);
        const result = model.MoveToolbar(start, id, target);
        assert.deepEqual(result, expect);
        assert.equal(JSON.stringify(start), before);
        everyIdOnce(result);
    });
});

test('move: leaving a row empty drops it and keeps the others', () =>
{
    const start = placement({ top: [ids.slice(1), [first]] });
    const result = model.MoveToolbar(start, first, { kind: 'edge', edge: 'top', row: 0, index: 0 });
    assert.deepEqual(result, placement({ top: [ids] }));
});

test('move: a lone toolbar to a new row at its own place stays put', () =>
{
    const start = placement({ top: [ids.slice(1), [first]] });
    const result = model.MoveToolbar(start, first, { kind: 'newRow', edge: 'top', row: 2 });
    assert.deepEqual(result, start);
});

test('move: within a pane head', () =>
{
    const start = placement({ top: [ids.slice(2)], panes: { P: [first, second] } });
    const result = model.MoveToolbar(start, first, { kind: 'pane', paneId: 'P', index: 2 });
    assert.deepEqual(result.panes, { P: [second, first] });
});

test('move: an unknown id changes nothing', () =>
{
    const start = model.DefaultToolbarPlacement();
    assert.deepEqual(model.MoveToolbar(start, 'nope', { kind: 'float', x: 1, y: 1 }), start);
});

test('drawn: toolbars of an unplaced pane go to the end of the last top row', () =>
{
    const stored = placement({ top: [ids.slice(2)], panes: { P: [first], Q: [second] } });
    const drawn = model.DrawnPlacement(stored, paneId => paneId === 'Q', false);
    assert.deepEqual(drawn.top, [[...ids.slice(2), first]]);
    assert.deepEqual(drawn.panes, { Q: [second] });
    assert.deepEqual(stored.panes, { P: [first], Q: [second] });
});

test('drawn: a phone draws every toolbar in one top row in group order', () =>
{
    const stored = placement({
        top: [ids.slice(3)],
        bottom: [[first]],
        panes: { P: [second] },
        floats: { [third]: { x: 1, y: 2 } },
    });
    const drawn = model.DrawnPlacement(stored, () => true, true);
    assert.deepEqual(drawn, placement({ top: [ids] }));
});

test('layouts normalize the toolbars and an old layout gets the default', () =>
{
    const panels = layouts.DefaultPanels();
    delete panels.toolbars;
    normalizeModel.NormalizeLayout(panels);
    assert.deepEqual(panels.toolbars, model.DefaultToolbarPlacement());
});

test('a built-in recipe with toolbars sets them on the layout', () =>
{
    const recipes = layoutConfig.layouts.list.filter(recipe => recipe.toolbars);
    assert.ok(recipes.length > 0);
    recipes.forEach(recipe =>
    {
        const resolved = layouts.ResolveWindowLayout(recipe, []);
        assert.deepEqual(resolved.panels.toolbars, model.NormalizeToolbarPlacement(recipe.toolbars));
    });
    const plain = layoutConfig.layouts.list.find(recipe => !recipe.toolbars);
    assert.deepEqual(
        layouts.ResolveWindowLayout(plain, []).panels.toolbars,
        model.DefaultToolbarPlacement(),
    );
});

test('toolbar moves do not change the preset letter', () =>
{
    const panels = layouts.DefaultPanels();
    const letter = layouts.PresetLetterOf(panels);
    panels.toolbars = model.MoveToolbar(panels.toolbars, first, { kind: 'float', x: 1, y: 2 });
    assert.equal(layouts.PresetLetterOf(panels), letter);
});

const FIT_CASES = [
    {
        name: 'a float that fits stays at its stored spot',
        stored: { x: 100, y: 80 },
        size: { width: 200, height: 60 },
        bounds: { width: 1000, height: 700 },
        expect: { x: 100, y: 80 },
    },
    {
        name: 'a shrunk frame moves the float in by its real size',
        stored: { x: 900, y: 650 },
        size: { width: 200, height: 60 },
        bounds: { width: 800, height: 500 },
        expect: { x: 600, y: 440 },
    },
    {
        name: 'a frame that grows again lets the float go back to its stored spot',
        stored: { x: 900, y: 650 },
        size: { width: 200, height: 60 },
        bounds: { width: 1280, height: 800 },
        expect: { x: 900, y: 650 },
    },
    {
        name: 'a float wider than the frame pins to the start',
        stored: { x: 50, y: 20 },
        size: { width: 900, height: 600 },
        bounds: { width: 390, height: 400 },
        expect: { x: 0, y: 0 },
    },
];

FIT_CASES.forEach(({ name, stored, size, bounds, expect }) =>
{
    test(`fitted float: ${name}`, () =>
    {
        assert.deepEqual(model.FittedFloatPosition(stored, size, bounds), expect);
    });
});

test('a saved layout keeps its toolbar placement through the layout shape check', async () =>
{
    const shape = await import('../tools/score-studio/studio/workspace/panels/panelsLayoutShape.js');
    const panels = layouts.DefaultPanels();
    panels.toolbars = model.MoveToolbar(panels.toolbars, first, { kind: 'float', x: 40, y: 50 });
    panels.toolbars = model.MoveToolbar(panels.toolbars, second, { kind: 'newRow', edge: 'left', row: 0 });
    const conformed = shape.ConformPanels(panels);
    assert.ok(conformed);
    assert.deepEqual(conformed.toolbars, panels.toolbars);
});

test('a float move wins over a repeated edge entry from an imported layout', () =>
{
    const imported = placement({ top: [[first, first, ...ids.slice(1)]] });
    const moved = model.MoveToolbar(imported, first, { kind: 'float', x: 10, y: 20 });
    assert.deepEqual(moved.floats, { [first]: { x: 10, y: 20 } });
    assert.ok(!moved.top.flat().includes(first));
    everyIdOnce(moved);
});
