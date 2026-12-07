// Unit tests for Phase 1: spriteRigOverrides runtime model, weighted frame durations, combat
// scale fitting, painted equipment Playtest toggle, and Sprite Studio catalog/serialization.
// Uses synthetic fixture ids only (no hardcoded game card/enemy/class ids).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    ComputeWeightedFrameDurations,
    GetActorSpriteRig,
    GetActorTriggerOverride,
    ResetLiveSpriteRigOverrides,
    SetLiveSpriteRigOverrides,
    SpriteRigRevision,
} from '../src/model/spriteRigOverrides.js';
import {
    DEFAULT_COMBAT_WEAPONS,
    IsStudioPaintedEquipmentEnabled,
    SetStudioPaintedEquipmentOverride,
} from '../src/model/combatWeaponPresentation.js';
import { targetBodyHeight } from '../src/ui/models/CombatViewportSizeModel.js';
import {
    AllSpriteActors,
    BuildSpriteCatalog,
    FilterSpriteCatalog,
    SerializeSpriteRigTable,
} from '../tools/score-studio/studio/workspace/sprites/spriteCatalogModel.js';

test('spriteRigOverrides applies live scale, anchor, and trigger overrides with clamping and revision bumps', () =>
{
    ResetLiveSpriteRigOverrides();
    const rev0 = SpriteRigRevision();
    assert.equal(GetActorSpriteRig('fixtureActor'), null);

    SetLiveSpriteRigOverrides({
        version: 1,
        actors: {
            fixtureActor: {
                combatScale: 1.45,
                anchorX: 12,
                anchorY: -8,
                usePaintedEquipment: true,
                groups: {
                    customSwing: {
                        label: 'Custom Swing',
                        triggers: ['fixtureTriggerA', 'fixtureTriggerB'],
                        frames: [
                            { file: 'assets/fixture/f1.webp', durationMs: 90, isContact: false },
                            { file: 'assets/fixture/f2.webp', durationMs: 180, isContact: true },
                        ],
                    },
                },
            },
            oversizedActor: {
                combatScale: 99,
            },
        },
    });

    assert.ok(SpriteRigRevision() > rev0);
    const rig = GetActorSpriteRig('fixtureActor');
    assert.equal(rig.combatScale, 1.45);
    assert.equal(rig.anchorX, 12);
    assert.equal(rig.anchorY, -8);
    assert.equal(rig.usePaintedEquipment, true);

    assert.equal(GetActorSpriteRig('oversizedActor').combatScale, 2.5);

    const clip = GetActorTriggerOverride('fixtureActor', 'fixtureTriggerB');
    assert.ok(clip);
    assert.equal(clip.groupId, 'customSwing');
    assert.equal(clip.frames.length, 2);
    assert.equal(clip.frames[1].isContact, true);
    assert.equal(GetActorTriggerOverride('fixtureActor', 'fixtureTriggerC'), null);
    ResetLiveSpriteRigOverrides();
});

test('ComputeWeightedFrameDurations honors explicit durationMs and relative duration weights', () =>
{
    const explicit = ComputeWeightedFrameDurations(
        [{ durationMs: 80 }, { durationMs: 240 }],
        300,
        50,
    );
    assert.deepEqual(explicit, [80, 240]);

    const weighted = ComputeWeightedFrameDurations(
        [{ duration: 1 }, { duration: 3 }],
        400,
        50,
    );
    assert.deepEqual(weighted, [100, 300]);
});

test('targetBodyHeight scales proportionally with combatScale while keeping default 1 unchanged', () =>
{
    const base = targetBodyHeight({ viewportHeight: 900, portraitPhone: false, ratio: 1, side: 'player' });
    const explicitOne = targetBodyHeight({
        viewportHeight: 900,
        portraitPhone: false,
        ratio: 1,
        side: 'player',
        combatScale: 1,
    });
    const scaled = targetBodyHeight({
        viewportHeight: 900,
        portraitPhone: false,
        ratio: 1,
        side: 'player',
        combatScale: 1.5,
    });
    assert.equal(explicitOne, base);
    assert.ok(Math.abs(scaled - base * 1.5) < 1e-6);
});

test('SetStudioPaintedEquipmentOverride toggles Playtest painted equipment without changing stock default', () =>
{
    assert.equal(DEFAULT_COMBAT_WEAPONS, true);
    assert.equal(IsStudioPaintedEquipmentEnabled(), false);
    SetStudioPaintedEquipmentOverride(true);
    assert.equal(IsStudioPaintedEquipmentEnabled(), true);
    SetStudioPaintedEquipmentOverride(false);
    assert.equal(IsStudioPaintedEquipmentEnabled(), false);
});

test('BuildSpriteCatalog and FilterSpriteCatalog expose sprites, sets, triggers, and reference models', () =>
{
    const actors = AllSpriteActors();
    assert.ok(actors.length > 20, 'expected player classes and enemies in sprite actors');
    const catalog = BuildSpriteCatalog();
    assert.ok(catalog.sprites.length > 20, 'expected individual sprites');
    assert.ok(catalog.sets.length > 20, 'expected animation sets');
    assert.ok(catalog.triggers.length >= 8, 'expected triggers');
    assert.ok(catalog.models.length > 10, 'expected reference models');

    const onlyModels = FilterSpriteCatalog(catalog, { mode: 'models' });
    assert.ok(onlyModels.length > 0 && onlyModels.every((item) => item.kind === 'models'));
    const enemySets = FilterSpriteCatalog(catalog, { mode: 'sets', classId: 'enemy' });
    assert.ok(enemySets.length > 0 && enemySets.every((item) => item.classId === 'enemy'));

    const serialized = SerializeSpriteRigTable({
        fixtureActor: {
            combatScale: 1.2,
            anchorX: 5.4,
            anchorY: -3.2,
            usePaintedEquipment: false,
            groups: {},
        },
    });
    assert.equal(serialized.version, 1);
    assert.equal(serialized.actors.fixtureActor.anchorX, 5);
    assert.equal(serialized.actors.fixtureActor.anchorY, -3);
});
