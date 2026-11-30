// Disabled effect multipliers read as 1 so a card value is the value played; additive
// per-point weights and an explicit 0 keep their authored value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScales } from '../src/content/generated/effectScales.js';
import { gameModule } from '../src/model/gameProfile.js';

const EFFECTS_MODULE = 'effects';
const MULTIPLIER_SUFFIX = 'Multiplier';
const AUTHORED_SCALE = 2;
const SWITCHED_OFF = 0;
const NEUTRAL = 1;
const ADDITIVE_WEIGHTS = Object.freeze([
    'strengthDamageWeight',
    'dexterityBlockWeight',
    'magicStatWeight',
    'statusBlockWeight',
]);

function effectsOf(settings)
{
    return gameModule(
        { formatVersion: 1, modules: { [EFFECTS_MODULE]: settings } },
        EFFECTS_MODULE,
    );
}

test('only multipliers are disabled, never an additive weight', () =>
{
    for (const key of effectScales.disabled)
    {
        assert.ok(key.endsWith(MULTIPLIER_SUFFIX), `${key} is a multiplier`);
    }
    for (const key of ADDITIVE_WEIGHTS)
    {
        assert.ok(!effectScales.disabled.includes(key), `${key} is not disabled`);
    }
});

test('a disabled multiplier reads as 1 while additive weights keep their value', () =>
{
    const authored = Object.fromEntries(
        [...effectScales.disabled, ...ADDITIVE_WEIGHTS].map(key => [key, AUTHORED_SCALE]),
    );
    const effects = effectsOf(authored);
    for (const key of effectScales.disabled)
    {
        assert.equal(effects[key], NEUTRAL, key);
    }
    for (const key of ADDITIVE_WEIGHTS)
    {
        assert.equal(effects[key], AUTHORED_SCALE, key);
    }
});

test('an explicit 0 on a disabled multiplier stays 0', () =>
{
    const authored = Object.fromEntries(effectScales.disabled.map(key => [key, SWITCHED_OFF]));
    const effects = effectsOf(authored);
    for (const key of effectScales.disabled)
    {
        assert.equal(effects[key], SWITCHED_OFF, key);
    }
});
