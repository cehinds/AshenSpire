import assert from 'node:assert/strict';
import test from 'node:test';
import { FittedLayer } from '../src/ui/components/layerFit.js';
import fixture from './fixtures/layer-fit-pin.json' with { type: 'json' };

const [sameTitle, edgeTitle] = fixture.titles;
const near = (actual, wanted, key) =>
    assert.ok(Math.abs(actual - wanted) < fixture.tolerance, key);

test(sameTitle, () =>
{
    const older = FittedLayer(fixture.layer, fixture.base, fixture.legacyFit, fixture.docWidth);
    const pinned = FittedLayer(fixture.layer, fixture.base, fixture.pinFit, fixture.docWidth);

    for (const key of fixture.keys)
    {
        near(pinned[key], older[key], key);
    }
});

test(edgeTitle, () =>
{
    const moved = FittedLayer(fixture.layer, fixture.base, fixture.topOnlyFit, fixture.docWidth);

    near(moved.y, fixture.base.y + fixture.topOnlyFit.pin.edges.top * fixture.unit, fixture.axes.y);
    near(moved.x, fixture.layer.x, fixture.axes.x);
    near(moved.w, fixture.layer.w, fixture.axes.w);
});
