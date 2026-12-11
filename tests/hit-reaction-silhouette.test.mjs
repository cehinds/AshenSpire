import test from 'node:test';
import assert from 'node:assert/strict';
import { HitReactionCssVars, HitTintFilter } from '../src/content/hitReactions.js';
import cases from './fixtures/hit-reaction-silhouette.json' with { type: 'json' };

test('an empty filter paints the colour as a solid silhouette', () =>
{
    const filter = HitTintFilter(cases.solid);
    assert.ok(filter.startsWith(cases.dataUriPrefix));
    const markup = decodeURIComponent(filter);
    for (const fragment of cases.expectedFragments)
    {
        assert.ok(markup.includes(fragment), fragment);
    }
});

test('a filter of the block\'s own wins and nothing at all gives none', () =>
{
    assert.equal(HitTintFilter(cases.filtered), cases.filtered.filter);
    assert.equal(HitTintFilter(undefined), '');
    assert.equal(HitTintFilter({ color: '' }), '');
});

test('a colour-only flash keeps its tint duration on a picture figure', () =>
{
    const vars = HitReactionCssVars({ blocks: { flash: cases.solid } });
    assert.ok(vars[cases.tintVar].startsWith(cases.dataUriPrefix));
    assert.equal(vars[cases.tintEndVar], String(cases.solid.to));
    const bare = HitReactionCssVars({ blocks: {} });
    assert.equal(bare[cases.tintEndVar], cases.emptyTintEnd);
});
