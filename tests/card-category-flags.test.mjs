// Card categories are rows of the card types registry; a type that states no flags behaves as
// every card always has, and a category states only what it changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CardCategoryFlags } from '../engine/kernel/cardCategory.js';
import fixture from './fixtures/card-category-flags.json' with { type: 'json' };

const { registry, plainCard, categoryCard, unknownCard } = fixture;

test(fixture.titles.plain, () =>
{
    assert.deepEqual(CardCategoryFlags(registry, plainCard), registry.flagDefaults);
});

test(fixture.titles.category, () =>
{
    const flags = CardCategoryFlags(registry, categoryCard);
    assert.deepEqual(flags, fixture.expectedCategoryFlags);
});

test(fixture.titles.unknown, () =>
{
    assert.deepEqual(CardCategoryFlags(registry, unknownCard), registry.flagDefaults);
});
