// A project may switch the weapon type defaults off, so a weapon keeps only its own mods.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GearPieceMods, GearTypeDefaultsEnabled } from '../src/model/gearEffects.js';
import fixture from './fixtures/weapon-type-defaults.json' with { type: 'json' };

function modsFor(subject)
{
    return GearPieceMods(fixture.piece, GearTypeDefaultsEnabled(subject));
}

test(fixture.titles.on, () =>
{
    assert.ok(modsFor(fixture.withDefaults).length > 0);
});

test(fixture.titles.off, () =>
{
    assert.deepEqual(modsFor(fixture.withoutDefaults), fixture.piece.mods);
});

test(fixture.titles.noPass, () =>
{
    assert.deepEqual(modsFor(fixture.noPass), fixture.piece.mods);
});
