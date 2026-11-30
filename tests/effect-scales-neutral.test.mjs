// Disabled effect multipliers read as 1 so a card value is the value played; additive
// per-point weights and an explicit 0 keep their authored value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScales } from '../src/content/generated/effectScales.js';
import { gameModule } from '../src/model/gameProfile.js';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'effect-scales-neutral.json';

const cases = ReadTestFixture(FIXTURE_NAME);

function effectsOf(settings)
{
    const profile = {
        formatVersion: cases.profileFormatVersion,
        modules: { [cases.effectsModule]: settings },
    };
    return gameModule(profile, cases.effectsModule);
}

function authoredAt(keys, value)
{
    return Object.fromEntries(keys.map(key => [key, value]));
}

function assertReads(effects, keys, expected)
{
    for (const key of keys)
    {
        assert.equal(effects[key], expected, key);
    }
}

test('only multipliers are disabled, never an additive weight', () =>
{
    for (const key of effectScales.disabled)
    {
        assert.ok(key.endsWith(cases.multiplierSuffix), `${key} is a multiplier`);
    }
    for (const key of cases.additiveWeights)
    {
        assert.ok(!effectScales.disabled.includes(key), `${key} is not disabled`);
    }
});

test('a disabled multiplier reads as 1 while additive weights keep their value', () =>
{
    const keys = [
        ...effectScales.disabled,
        ...cases.additiveWeights,
    ];
    const effects = effectsOf(authoredAt(keys, cases.authoredScale));
    assertReads(effects, effectScales.disabled, cases.neutral);
    assertReads(effects, cases.additiveWeights, cases.authoredScale);
});

test('an explicit 0 on a disabled multiplier stays 0', () =>
{
    const effects = effectsOf(authoredAt(effectScales.disabled, cases.switchedOff));
    assertReads(effects, effectScales.disabled, cases.switchedOff);
});
