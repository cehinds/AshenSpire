// The attribute points a class card gives while its class is held: its effects, and the passive
// triggers of a card whose category is active while its class is held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ClassCardAttributeBonus } from '../engine/kernel/classCardBonus.js';
import fixture from './fixtures/class-card-bonus.json' with { type: 'json' };

function bonusOf(scenario)
{
    const card = fixture.cards[scenario.card];

    return ClassCardAttributeBonus(fixture.classRow, () => card, fixture.cardTypes);
}

for (const scenario of fixture.scenarios)
{
    test(scenario.title, () =>
    {
        assert.deepEqual(bonusOf(scenario), scenario.expected);
    });
}
