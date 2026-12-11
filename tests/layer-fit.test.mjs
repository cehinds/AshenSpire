import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ExplicitRect, InsetRect } from '../src/model/layerFit.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/layer-fit.json', import.meta.url)));
const TOLERANCE = 1e-9;

function assertRect(actual, expected)
{
    for (const key of fixture.rectKeys)
    {
        assert.ok(Math.abs(actual[key] - expected[key]) < TOLERANCE, key);
    }
}

test('an inset pulls the rectangle in from each side', () =>
{
    assertRect(InsetRect(fixture.source, fixture.sides, fixture.scale), fixture.expectedInset);
});

test('an inset that leaves nothing gives no rectangle', () =>
{
    assert.equal(InsetRect(fixture.source, fixture.tooLargeSides, fixture.scale), null);
});

test('explicit values replace the layer and blanks keep it', () =>
{
    assertRect(
        ExplicitRect(fixture.layer, fixture.fit, fixture.rectKeys),
        fixture.expectedExplicit,
    );
});
