// Card categories are rows of the card types registry; a type that states no flags behaves as
// every card always has, and a category states only what it changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CardCategoryFlags,
    CardHasCost,
    CardIsPlayable,
    CardMayEnter,
} from '../engine/kernel/cardCategory.js';
import fixture from './fixtures/card-category-flags.json' with { type: 'json' };

const {
    registry,
    plainCard,
    categoryCard,
    unknownCard,
    typedCard,
    costlessCard,
} = fixture;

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

test(fixture.titles.fallback, () =>
{
    assert.equal(CardCategoryFlags(registry, typedCard).entersHand, false);
});

test(fixture.titles.places, () =>
{
    for (const [place, expected] of Object.entries(fixture.expectedPlaces))
    {
        assert.equal(CardMayEnter(registry, typedCard, place), expected, place);
    }
});

test(fixture.titles.playable, () =>
{
    assert.equal(CardIsPlayable(registry, typedCard), false);
    assert.equal(CardIsPlayable(registry, plainCard), true);
});

test(fixture.titles.cost, () =>
{
    assert.equal(CardHasCost(registry, costlessCard), false);
    assert.equal(CardHasCost(registry, plainCard), true);
});
