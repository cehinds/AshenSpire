import test from 'node:test';
import assert from 'node:assert/strict';
import { HitEventPalette } from '../src/ui/hitEventPalette.js';
import cases from './fixtures/hit-reaction-palette.json' with { type: 'json' };

const { titles } = cases;

test(titles.layer, () =>
{
    assert.equal(HitEventPalette(cases.withEffect), cases.frost);
});

test(titles.list, () =>
{
    assert.equal(HitEventPalette(cases.listOnly), cases.frost);
});

test(titles.receipt, () =>
{
    assert.equal(HitEventPalette(cases.receipt), cases.fire);
    assert.equal(HitEventPalette(cases.bare), undefined);
    assert.equal(HitEventPalette(null), undefined);
});
