// The Weapon arts feature (games/ashenspire/content/gameFeatures.json): on by default; its own
// flags, applied, make weapons add no art cards to the deck and hide the art line on their card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { gameFeatures } from '../src/content/generated/gameFeatures.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { equipPiece, stampDeck } from '../src/model/loadout.js';
import { weaponArtName } from '../src/model/equipmentCompare.js';

const FEATURE_ID = 'weaponArts';
const CLASS_ID = 'reaver';
const SEED = 511;
const NONE = 0;
const GAME_CORE = 'ashen.core@2.0.0';
const FORMAT_VERSION = 1;
const UNLOCKS = { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } };
const feature = gameFeatures.features.find((row) => row.id === FEATURE_ID);

function worldWith(modules)
{
    const profile = resolveGameProfile({
        formatVersion: FORMAT_VERSION,
        core: GAME_CORE,
        modules,
    });
    const content = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(content), profile);
}

function modulesWhenOff()
{
    const modules = {};
    for (const flag of feature.flags)
    {
        modules[flag.module] = {
            ...modules[flag.module],
            [flag.setting]: flag.off,
        };
    }
    return modules;
}

function artsOf(run)
{
    return run.deck.filter((card) => card.equipmentRole === 'weaponArt');
}

function weaponWithArt(registries)
{
    return registries.equipment.armaments
        .find((row) => row.weaponCardPackage?.combatKit?.artCardId);
}

function wornWeaponRun(registries, weapon)
{
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        profileMeta: UNLOCKS,
    });
    const owns = { has: () => true };
    equipPiece(registries, run.loadout, 'rightHand', NONE, weapon.id, owns, {
        inCombat: false,
        classId: run.class,
        attributes: run.attributes,
    });
    stampDeck(registries, run);
    return run;
}

test('the Weapon arts feature is on by default', () =>
{
    assert.equal(feature.default, true);
});

test('with the feature on a worn weapon adds its art card', () =>
{
    const registries = worldWith({});
    const run = wornWeaponRun(registries, weaponWithArt(registries));
    assert.ok(artsOf(run).length > NONE);
});

test('with the feature off a worn weapon adds no art card', () =>
{
    const registries = worldWith(modulesWhenOff());
    const run = wornWeaponRun(registries, weaponWithArt(registries));
    assert.equal(artsOf(run).length, NONE);
});

test('with the feature off the weapon card shows no art line', () =>
{
    const on = worldWith({});
    const off = worldWith(modulesWhenOff());
    assert.notEqual(weaponArtName(on, weaponWithArt(on)), '');
    assert.equal(weaponArtName(off, weaponWithArt(off)), '');
});
