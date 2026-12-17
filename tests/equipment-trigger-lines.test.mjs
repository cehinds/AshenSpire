// Weapon and armour card text comes from the piece's named triggers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentModLines } from '../src/model/equipmentCompare.js';
import fixture from './fixtures/equipment-trigger-lines.json' with { type: 'json' };

test(fixture.titles.named, () =>
{
    const lines = equipmentModLines(fixture.registries, fixture.weapon);

    assert.deepEqual(lines, fixture.expected.named);
});

test(fixture.titles.unnamed, () =>
{
    const lines = equipmentModLines(fixture.registries, fixture.plainWeapon);

    assert.deepEqual(lines, fixture.expected.unnamed);
});

test(fixture.titles.partial, () =>
{
    const lines = equipmentModLines(fixture.registries, fixture.weapon);

    assert.ok(!lines.some((line) => line.startsWith(fixture.hiddenName)));
});
