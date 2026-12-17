// A relic's or a weapon's passive triggers change a character's numbers the same way in Studio's
// derived stats as in a fight: the fixture carriers feed both and the results are compared.
import './helpers/studioStorageGlobal.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/passive-triggers.json' with { type: 'json' };
import { EffectiveEntityAttributes } from '../src/model/entityModifiers.js';
import { StartFixtureFight } from './combatRulesHarness.mjs';
import {
    EffectiveAttributes,
    LoadoutModifiers,
    PoolChanges,
} from '../tools/score-studio/studio/workspace/character/characterModifiers.js';

const NONE = 0;
const PINNED_RULES = { derivedStatRuleSnapshot: fixture.pinnedRules };

function startFight(relicIds)
{
    return StartFixtureFight(fixture, [], relicIds, PINNED_RULES);
}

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

test(fixture.titles.studioCurse, () =>
{
    const [curseId] = fixture.staminaCase.relics;
    const registries = studioRegistries([relicRow(curseId)], []);
    const hydrated = { loadout: { startingRelic: curseId } };
    const modifiers = LoadoutModifiers(hydrated, registries);
    const combat = startFight([curseId]);
    const base = combat.player.attributes || {};
    const studio = EffectiveAttributes(base, modifiers);
    const game = EffectiveEntityAttributes(combat, combat.player, base);
    for (const attribute of Object.keys(fixture.attributeCases[1].changes))
    {
        assert.equal(studio[attribute], game[attribute], attribute);
    }
    const plain = startFight([]).player.maxStamina;
    assert.equal(PoolChanges(modifiers).sp, combat.player.maxStamina - plain);
});

test(fixture.titles.studioWeapon, () =>
{
    const [twoHandedId] = fixture.attributeCases[0].relics;
    const gear = { id: fixture.gearId, triggers: relicRow(twoHandedId).triggers };
    const registries = studioRegistries([], [gear]);
    const hydrated = { loadout: { mainHand: gear.id } };
    const studio = EffectiveAttributes({}, LoadoutModifiers(hydrated, registries));
    assert.equal(studio.might, fixture.attributeCases[0].changes.might);
});

test(fixture.titles.conditional, () =>
{
    const [smashId] = fixture.damageCases[0].relics;
    const registries = studioRegistries([relicRow(smashId)], []);
    const modifiers = LoadoutModifiers({ loadout: { startingRelic: smashId } }, registries);
    assert.equal(modifiers.length, NONE);
});
