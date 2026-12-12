// Studio prints the stacked value with a line per modifier, from the same resolver the game uses.
import './studioBrowserShim.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/character-breakdown.json' with { type: 'json' };
import { BreakdownText } from '../tools/score-studio/studio/workspace/character/characterBreakdown.js';
import { AttributeStack } from '../tools/score-studio/studio/workspace/character/characterModifiers.js';
import { StatModifierTarget } from '../tools/score-studio/engineAdapter.js';

function modifiers()
{
    return fixture.carriers.map((carrier) => (
        {
            target: StatModifierTarget(fixture.attribute),
            amount: carrier.amount,
            source: carrier.name,
        }
    ));
}

test(fixture.names.attribute, () =>
{
    const stack = AttributeStack(modifiers(), fixture.attribute, fixture.attributeBase);
    assert.equal(stack.value, fixture.attributeTotal);
});

test(fixture.names.text, () =>
{
    const stack = AttributeStack(modifiers(), fixture.attribute, fixture.attributeBase);
    const text = BreakdownText(fixture.name, { ...stack, base: fixture.cardBase, value: fixture.cardTotal });
    assert.equal(text, fixture.expectedText);
});
