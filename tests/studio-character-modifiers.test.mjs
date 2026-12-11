// A relic's or a weapon's passive triggers change a character's numbers the same way in Studio's
// derived stats as in a fight: the fixture carriers feed both and the results are compared.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { EffectiveEntityAttributes } from '../src/model/entityModifiers.js';
import { StartFixtureFight } from './combatRulesHarness.mjs';

globalThis.localStorage ??= {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
};
const { EffectiveAttributes, LoadoutModifiers, PoolChanges } = await import(
    '../tools/score-studio/studio/workspace/character/characterModifiers.js'
);

const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('./fixtures/passive-triggers.json', import.meta.url)), 'utf8'),
);
const NONE = 0;

function studioRegistries(relicRows, gearRows)
{
    return {
        relics: new Map(relicRows.map(row => [row.id, row])),
        gameProfile: { content: { gear: gearRows } },
    };
}

function relicRow(id)
{
    return fixture.relics.find(row => row.id === id);
}

test('Studio reads the curse relic like the fight does', () =>
{
    const [curseId] = fixture.staminaCase.relics;
    const registries = studioRegistries([relicRow(curseId)], []);
    const hydrated = { loadout: { startingRelic: curseId } };
    const modifiers = LoadoutModifiers(hydrated, registries);
    const combat = StartFixtureFight(fixture, [], [curseId]);
    const base = combat.player.attributes || {};
    const studio = EffectiveAttributes(base, modifiers);
    const game = EffectiveEntityAttributes(combat, combat.player, base);
    for (const attribute of Object.keys(fixture.attributeCases[1].changes))
    {
        assert.equal(studio[attribute], game[attribute], attribute);
    }
    const plain = StartFixtureFight(fixture, [], []).player.maxStamina;
    assert.equal(PoolChanges(modifiers).sp, combat.player.maxStamina - plain);
});

test('Studio reads a weapon trait as a stat change', () =>
{
    const [twoHandedId] = fixture.attributeCases[0].relics;
    const gear = { id: 'fixture.weapon', triggers: relicRow(twoHandedId).triggers };
    const registries = studioRegistries([], [gear]);
    const hydrated = { loadout: { mainHand: gear.id } };
    const studio = EffectiveAttributes({}, LoadoutModifiers(hydrated, registries));
    assert.equal(studio.might, fixture.attributeCases[0].changes.might);
});

test('a conditional modifier is not a standing stat change', () =>
{
    const [smashId] = fixture.damageCases[0].relics;
    const registries = studioRegistries([relicRow(smashId)], []);
    const modifiers = LoadoutModifiers({ loadout: { startingRelic: smashId } }, registries);
    assert.equal(modifiers.length, NONE);
});
