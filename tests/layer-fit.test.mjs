import assert from 'node:assert/strict';
import test from 'node:test';
import { ExplicitRect, InsetRect } from '../src/model/layerFit.js';
import fixture from './fixtures/layer-fit.json' with { type: 'json' };

const [insetTitle, emptyTitle, explicitTitle] = fixture.titles;

function assertRect(actual, expected)
{
    for (const key of fixture.rectKeys)
    {
        assert.ok(Math.abs(actual[key] - expected[key]) < fixture.tolerance, key);
    }
}

test(insetTitle, () =>
{
    assertRect(InsetRect(fixture.source, fixture.sides, fixture.scale), fixture.expectedInset);
});

test(emptyTitle, () =>
{
    assert.equal(InsetRect(fixture.source, fixture.tooLargeSides, fixture.scale), null);
});

test(explicitTitle, () =>
{
    assertRect(
        ExplicitRect(fixture.layer, fixture.fit, fixture.rectKeys),
        fixture.expectedExplicit,
    );
});
