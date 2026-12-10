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
    ResolveEffectivePoseScale,
    SetLiveSpriteRigOverrides,
    SpriteRigRevision,
    ValidateSpriteRigTable,
} from '../src/model/spriteRigOverrides.js';
import {
    bodyPlacement,
    bodyScaleFactor,
} from '../src/ui/models/CombatBodyModel.js';
import {
    AnalyzeFrameAnomalies,
    BuildSpriteRigDiff,
} from '../tools/score-studio/studio/workspace/sprites/spriteRigAnalysis.js';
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

import classes from '../games/ashenspire/content/classes.json' with { type: 'json' };
import equipmentAnimations from '../content/config/ui/presentation/equipmentAnimations.json' with { type: 'json' };
import stockOverrides from '../games/ashenspire/content/spriteRigOverrides.json' with { type: 'json' };
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { alternativeCardAnimations } from '../src/content/alternativeCardAnimations.js';
import { alternativeSelectedStances } from '../src/content/alternativeSelectedStances.js';
import { enemyExpansion } from '../src/content/enemyExpansion.js';
import { COMBAT_BODY_LANDMARKS } from '../src/content/combatBodyLandmarks.js';
import { LAYERED_SCENES } from '../src/content/layeredEnvironments.js';
import { RegisterGameContent } from '../tools/score-studio/studio/gameSource.js';

const REGISTERED_CONTENT = {
    classes,
    equipmentAnimations,
    alternativeCardAnimations,
    alternativeSelectedStances,
    enemyExpansion,
    combatBodyLandmarks: COMBAT_BODY_LANDMARKS,
    layeredScenes: LAYERED_SCENES,
    spriteRigOverrides: stockOverrides,
    studioDebugProtocol: protocol,
    spriteRigValidator: ValidateSpriteRigTable,
};

for (const [kind, value] of Object.entries(REGISTERED_CONTENT))
{
    RegisterGameContent(kind, value);
}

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

test('bodyScaleFactor and bodyPlacement keep squatting poses proportioned and lock overhead HUD height to standing idle', () =>
{
    const squatLandmarks = { headY: 200, feetY: 480, height: 512 };
    const standingRef = 400;
    const naiveFactor = bodyScaleFactor(standingRef, squatLandmarks);
    const squatFactor = bodyScaleFactor(standingRef, squatLandmarks, 0.72, false);
    const lockedFactor = bodyScaleFactor(standingRef, squatLandmarks, 0.72, true);
    assert.ok(naiveFactor > 1.4, 'without poseScale a crouch landmark stretches above 1.4x');
    assert.ok(Math.abs(squatFactor - (400 * 0.72) / 280) < 1e-6, 'squat poseScale prevents ballooning');
    assert.equal(lockedFactor, 0.72, 'lockIdlePixelScale uses poseScale directly');

    const placed = bodyPlacement(
        { left: 100, top: 20, width: 512, height: 512, anchorX: 356 },
        squatLandmarks,
        standingRef,
        480,
        0.72,
        false,
    );
    assert.equal(placed.body.headY, 480 - standingRef, 'overhead HUD headY must remain locked to canonical standing height');
    assert.equal(placed.body.feetY, 480);
});

test('Class inheritance, ResolveEffectivePoseScale, validation, alpha anomaly detection, and diff builder work cleanly', () =>
{
    ResetLiveSpriteRigOverrides();
    SetLiveSpriteRigOverrides({
        version: 1,
        classes: {
            fixtureArchetype: {
                combatScale: 1.15,
                anchorX: 6,
                anchorY: -4,
                lockIdlePixelScale: true,
                groups: {
                    fixtureCrouch: {
                        label: 'Fixture Crouch',
                        poseType: 'squat',
                        poseScale: 0.72,
                        triggers: ['fixtureCrouchTrig'],
                        frames: [{ file: 'assets/fixture/crouch.webp', durationMs: 140 }],
                    },
                },
            },
        },
        actors: {},
    });

    const inherited = GetActorSpriteRig('fixtureVariant', 'fixtureArchetype');
    assert.ok(inherited);
    assert.equal(inherited.inheritedFromClass, true);
    assert.equal(inherited.combatScale, 1.15);
    assert.equal(inherited.lockIdlePixelScale, true);

    const clip = GetActorTriggerOverride('fixtureVariant', 'fixtureCrouchTrig', 'fixtureArchetype');
    assert.ok(clip);
    assert.equal(clip.poseScale, 0.72);
    assert.equal(clip.inherited, true);

    const eff = ResolveEffectivePoseScale(inherited, clip, { scale: 1.0 });
    assert.ok(Math.abs(eff.totalScale - 1.15 * 0.72) < 1e-6);

    const issues = ValidateSpriteRigTable({
        version: 1,
        classes: {},
        actors: {
            fixtureBad: {
                combatScale: 2.4,
                anchorX: 180,
                groups: {
                    emptyGrp: { frames: [] },
                },
            },
        },
    });
    assert.ok(issues.some((item) => item.kind === 'extremeScale'));
    assert.ok(issues.some((item) => item.kind === 'extremeAnchor'));
    assert.ok(issues.some((item) => item.kind === 'emptyGroup'));

    const report = AnalyzeFrameAnomalies(
        { width: 512, height: 512, bottomPaddingPx: 64, footCentroidX: 280, fillRatio: 0.92 },
        { width: 512, height: 512, bottomPaddingPx: 8, footCentroidX: 256, fillRatio: 0.70 },
        1.0,
    );
    assert.ok(report.autoGroundOffsetY > 12);
    assert.ok(report.anomalies.some((a) => a.kind === 'floatingFeet'));
    assert.ok(report.anomalies.some((a) => a.kind === 'zoomedCrop'));

    const diff = BuildSpriteRigDiff(
        { version: 1, classes: {}, actors: {} },
        { version: 1, classes: { fixtureArchetype: { combatScale: 1.1 } }, actors: { fixtureVariant: { combatScale: 1.2 } } },
    );
    assert.equal(diff.length, 2);
    assert.ok(diff.every((row) => row.kind === 'added'));
    ResetLiveSpriteRigOverrides();
});
