import test from 'node:test';
import assert from 'node:assert/strict';
import { HitReactionCssVars, HitTintFilter } from '../src/model/authoredHitReactions.js';
import cases from './fixtures/hit-reaction-silhouette.json' with { type: 'json' };

const { titles } = cases;

test(titles.solid, () =>
{
    const filter = HitTintFilter(cases.solid);
    assert.ok(filter.startsWith(cases.dataUriPrefix));
    const markup = decodeURIComponent(filter);
    for (const fragment of cases.expectedFragments)
    {
        assert.ok(markup.includes(fragment), fragment);
    }
});

test(titles.own, () =>
{
    assert.equal(HitTintFilter(cases.filtered), cases.filtered.filter);
    assert.equal(HitTintFilter(undefined), '');
    assert.equal(HitTintFilter(cases.noColor), '');
});

test(titles.duration, () =>
{
    const vars = HitReactionCssVars({ blocks: { flash: cases.solid } });
    assert.ok(vars[cases.tintVar].startsWith(cases.dataUriPrefix));
    assert.equal(vars[cases.tintEndVar], String(cases.solid.to));
    const bare = HitReactionCssVars({ blocks: {} });
    assert.equal(bare[cases.tintEndVar], cases.emptyTintEnd);
});
