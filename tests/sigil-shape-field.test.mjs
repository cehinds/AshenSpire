// The Sigils section's shape field wraps path data and refuses anything but plain shapes.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    IsSafeSigilMarkup,
    SigilMarkup,
} from '../tools/score-studio/contentEditor/formKit/sigilShape.js';
import fixture from './fixtures/sigil-shape-field.json' with { type: 'json' };

test(fixture.title, () =>
{
    for (const row of fixture.wraps)
    {
        assert.equal(SigilMarkup(row.text), row.markup);
    }
    for (const markup of fixture.safe)
    {
        assert.ok(IsSafeSigilMarkup(markup), markup);
    }
    for (const markup of fixture.unsafe)
    {
        assert.ok(!IsSafeSigilMarkup(markup), markup);
    }
});
