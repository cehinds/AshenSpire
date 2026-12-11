// Gesture geometry: move, resize, pins and snap give the rects and deltas in the fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/gesture-geometry.json' with { type: 'json' };
import {
    MovePins,
    MoveRect,
    ResizeRect,
    SnapDelta,
} from '../tools/score-studio/studio/gestureGeometry.js';

function assertClose(actual, expected, name)
{
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), name);
    for (const key of Object.keys(expected))
    {
        assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${name}: ${key} ${actual[key]}`);
    }
}

for (const move of cases.move)
{
    test(`MoveRect ${move.name}`, () =>
    {
        const moved = MoveRect(cases.start, move.dx, move.dy, cases.face);
        assertClose(moved, move.expect, move.name);
        assert.equal(moved.w, cases.start.w);
        assert.equal(moved.h, cases.start.h);
    });
}

for (const resize of cases.resize)
{
    test(`ResizeRect ${resize.name}`, () =>
    {
        const options = { bounds: cases.face, ...resize.options };
        const result = ResizeRect(cases.start, resize.handle, resize.dx, resize.dy, options);
        assertClose(result, resize.expect, resize.name);
    });
}

for (const pin of cases.pins)
{
    test(`MovePins ${pin.name}`, () =>
    {
        assert.deepEqual(MovePins(pin.pins, pin.dx, pin.dy), pin.expect);
    });
}

test('MovePins keeps the pinned span', () =>
{
    const pins = { top: 10, right: 20, bottom: 30, left: 40 };
    const moved = MovePins(pins, 7, -4);
    assert.equal(moved.left + moved.right, pins.left + pins.right);
    assert.equal(moved.top + moved.bottom, pins.top + pins.bottom);
});

for (const snap of cases.snap)
{
    test(`SnapDelta ${snap.name}`, () =>
    {
        const result = SnapDelta(snap.value, snap.step, snap.threshold, snap.targets);
        assert.deepEqual(result, snap.expect);
    });
}
