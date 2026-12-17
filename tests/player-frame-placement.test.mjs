import fixture from './fixtures/player-frame-placement.json' with { type: 'json' };
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    PlacePlayerFrame,
    PlayerFrameEnvelope,
    PlayerRootHudLeft,
    PlayerTargetPolygon,
} from '../src/ui/models/PlayerFramePlacement.js';
import { alternativeCombatComposition } from '../src/ui/models/CombatCompositionModel.js';
import { InstallLiveOverlayHost } from '../src/model/liveOverlayHost.js';
import {
    ComputeWeightedFrameDurations,
    GetActorSpriteRig,
    GetActorTriggerOverride,
    ResetLiveSpriteRigOverrides,
    ResolveSpriteRigSelection,
    SetLiveSpriteRigOverrides,
} from '../src/model/spriteRigOverrides.js';

const base = fixture.known.options;

test(fixture.known.title, () =>
{
    const placed = PlacePlayerFrame(base);
    assert.deepEqual(placed.receipt.draw, fixture.known.draw);
    assert.deepEqual(placed.receipt.root, fixture.known.root);
    const crouch = PlacePlayerFrame({
        ...base,
        frame: { ...base.frame, headY: fixture.known.crouchHead },
    });
    assert.deepEqual(crouch.receipt.draw, placed.receipt.draw);
    const airborne = PlacePlayerFrame({ ...base, calibration: fixture.known.airborne });
    assert.deepEqual(airborne.receipt.root, fixture.known.airborneRoot);
    assert.equal(airborne.width, fixture.known.draw.width);
});

test(fixture.native.title, () =>
{
    const full = PlacePlayerFrame(base);
    const small = PlacePlayerFrame({ ...base, nativeSize: fixture.native.smallSize });
    assert.deepEqual(small.receipt.draw, full.receipt.draw);
    assert.equal(small.receipt.sourceToStage[0], fixture.native.smallPixelScale);
    assert.equal(full.receipt.sourceToStage[0], fixture.native.fullPixelScale);
    const bookend = PlacePlayerFrame({
        ...base,
        frame: { ...base.frame, pose: fixture.native.returnPose },
    });
    assert.deepEqual(bookend.receipt.draw, full.receipt.draw);
});

test(fixture.overrides.title, () =>
{
    const calibrated = PlacePlayerFrame({ ...base, ...fixture.overrides.options });
    assert.deepEqual(calibrated.receipt.root, fixture.overrides.root);
    assert.equal(calibrated.width, fixture.overrides.width);
    const fallback = PlacePlayerFrame({ ...base, ...fixture.overrides.options, calibration: null });
    assert.equal(fallback.receipt.status, fixture.overrides.status);
    assert.deepEqual(fallback.receipt.root, calibrated.receipt.root);
    assert.equal(fallback.width, fixture.overrides.width);
    assert.equal(fallback.receipt.override.lockIdlePixelScale, true);
});

test(fixture.lock.title, () =>
{
    const unlocked = PlacePlayerFrame(base);
    const lockedOptions = {
        ...base,
        rig: { lockIdlePixelScale: true },
        idleCalibrationScale: fixture.lock.idleCalibrationScale,
    };
    const locked = PlacePlayerFrame(lockedOptions);
    assert.equal(unlocked.width, fixture.known.draw.width);
    assert.equal(locked.width, fixture.lock.width);
    assert.deepEqual(locked.receipt.root, unlocked.receipt.root);
    const small = PlacePlayerFrame({
        ...lockedOptions,
        nativeSize: fixture.native.smallSize,
        group: { poseScale: fixture.lock.halfScale },
    });
    assert.equal(small.width, fixture.lock.halfWidth);
    assert.equal(small.receipt.override.calibrationScaleApplied, false);
    const candidate = PlacePlayerFrame({
        ...base,
        calibration: { ...base.calibration, status: fixture.lock.candidate },
    });
    assert.equal(candidate.receipt.status, fixture.lock.candidate);
});

test(fixture.reach.title, () =>
{
    const [placed] = alternativeCombatComposition(fixture.reach.options);
    assert.equal(placed.x, fixture.reach.x);
    assert.equal(placed.scale, 1);
    assert.equal(placed.actionReachFits, true);
    const [impossible] = alternativeCombatComposition({
        ...fixture.reach.options,
        width: fixture.reach.impossibleWidth,
    });
    assert.equal(impossible.x, fixture.reach.impossibleX);
    assert.equal(impossible.scale, 1);
    assert.equal(impossible.actionReachFits, false);
});

test(fixture.crop.title, () =>
{
    const placement = PlacePlayerFrame(fixture.crop);
    assert.deepEqual(PlayerFrameEnvelope(fixture.crop.frame, placement), fixture.crop.envelope);
});

test(fixture.overrideTable.title, () =>
{
    const row = fixture.overrideTable;
    InstallLiveOverlayHost({
        readOverlay: () => row.table,
        notifyRefresh()
        {},
    });
    try
    {
        SetLiveSpriteRigOverrides(row.table);
        const group = GetActorTriggerOverride(row.actorId, row.trigger, row.actorId);
        assert.equal(group.frames[0].file, row.firstFile);
        assert.deepEqual(
            ComputeWeightedFrameDurations(group.frames, row.totalMs, 0),
            row.durations,
        );
        ResetLiveSpriteRigOverrides();
        assert.equal(GetActorSpriteRig(row.actorId), null);
    }
    finally
    {
        ResetLiveSpriteRigOverrides();
        InstallLiveOverlayHost(null);
    }
});

test(fixture.hud.title, () =>
{
    for (const row of fixture.hud.cases)
    {
        assert.equal(PlayerRootHudLeft(row), row.left);
    }
});

test(fixture.head.title, () =>
{
    const calibration = { ...base.calibration, head: fixture.head.head };
    const full = PlacePlayerFrame({ ...base, calibration });
    const small = PlacePlayerFrame({ ...base, calibration, nativeSize: fixture.native.smallSize });
    assert.equal(full.head.y, fixture.head.expectedY);
    assert.equal(full.head.uncertainty, fixture.head.expectedUncertainty);
    assert.deepEqual(small.head, full.head);
});

test(fixture.quad.title, () =>
{
    const row = fixture.quad;
    assert.deepEqual(PlayerTargetPolygon(row), row.expected);
    assert.deepEqual(
        PlayerTargetPolygon({ ...row, actualRoot: row.overlayRoot, unit: row.scaledUnit }),
        row.overlayExpected,
    );
    assert.deepEqual(PlayerTargetPolygon(row), row.expected);
    assert.deepEqual(PlayerTargetPolygon({ ...row, actualRoot: row.canonicalRoot }), row.polygon);
});


test(fixture.triggerValidation.title, () =>
{
    const row = fixture.triggerValidation;
    const sourceFor = group => ({ actors: {
        [row.actorId]: { classId: row.classId,
            groups: { [row.groupId]: { ...group, frames: [{ file: row.file }] } } },
    }, classes: {} });
    const select = (source, groupId) => ResolveSpriteRigSelection({
        source, actorId: row.actorId, trigger: row.trigger, groupId,
    });
    try
    {
        for (const group of row.malformed)
        {
            const source = sourceFor(group);
            assert.equal(select(source).group, null);
            const explicit = select(source, row.groupId).group;
            assert.equal(explicit.frames[row.firstFrameIndex].file, row.file);
            assert.deepEqual(explicit.triggers, []);
            SetLiveSpriteRigOverrides(source);
            assert.equal(GetActorTriggerOverride(row.actorId, row.trigger), null);
            source.classes[row.classId] = { groups: { [row.classGroupId]: {
                triggers: row.validTriggers, frames: [{ file: row.classFile }],
            } } };
            assert.equal(select(source).group.frames[row.firstFrameIndex].file, row.classFile);
        }
        const valid = sourceFor({ triggers: row.validTriggers });
        assert.equal(select(valid).group.frames[row.firstFrameIndex].file, row.file);
        SetLiveSpriteRigOverrides(valid);
        assert.equal(GetActorTriggerOverride(row.actorId, row.trigger)
            .frames[row.firstFrameIndex].file, row.file);
    }
    finally
    {
        ResetLiveSpriteRigOverrides();
    }
});
