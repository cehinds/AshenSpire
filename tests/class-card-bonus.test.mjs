// The attribute points a class card gives while its class is held: its effects, and the passive
// triggers of a card whose category is active while its class is held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ClassCardAttributeBonus } from '../engine/kernel/classCardBonus.js';
import fixture from './fixtures/class-card-bonus.json' with { type: 'json' };

function bonusOf(cardName)
{
    const card = fixture.cards[cardName];

    return ClassCardAttributeBonus(fixture.classRow, () => card, fixture.cardTypes);
}

test(fixture.titles.effects, () =>
{
    assert.deepEqual(bonusOf('legacy'), fixture.expected.legacy);
});

test(fixture.titles.category, () =>
{
    assert.deepEqual(bonusOf('passive'), fixture.expected.passive);
});

test(fixture.titles.ungated, () =>
{
    assert.deepEqual(bonusOf('plainPassive'), fixture.expected.plainPassive);
});

test(fixture.titles.conditional, () =>
{
    assert.deepEqual(bonusOf('conditional'), fixture.expected.conditional);
});
