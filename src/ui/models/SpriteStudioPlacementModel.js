import { COMBAT_BODY_LANDMARKS } from '../../content/combatBodyLandmarks.js';
import { playerFrameCalibration } from '../../content/playerFrameCalibration.js';
import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';
import { spriteRigOverrides as stockRigs } from '../../content/generated/spriteRigOverrides.js';
import {
    ComputeWeightedFrameDurations,
    NormalizeSpriteRigGroup,
    ResolveSpriteRigSelection,
} from '../../model/spriteRigOverrides.js';
import { CanonicalPlayerFramePath, KnownPlayerFrames, PlayerFramesForClass } from './PlayerFrameCatalog.js';
import {
    PlacePlayerFrame,
    PlayerFrameEnvelope,
    PlayerReferenceBodyHeight,
    ResolvePlayerFrame,
} from './PlayerFramePlacement.js';

const { preview } = rules;
const floor = [rules.stageRoot[preview.xIndex], rules.stageFloor];

function draftSource(options)
{
    const source = options.rigTable || stockRigs;
    if (!options.draft)
    {
        return source;
    }
    const { rig, group } = ResolveSpriteRigSelection({ ...options, source });
    const actor = source.actors?.[options.actorId];
    const selectedGroup = group || options.group;
    return {
        ...source,
        actors: {
            ...source.actors,
            [options.actorId]: {
                ...actor,
                ...options.draft.rig,
                groups: {
                    ...rig?.groups,
                    ...(selectedGroup ? {
                        [options.groupId]: { ...selectedGroup, ...options.draft.group },
                    } : {}),
                },
            },
        },
    };
}

/**
 * Supplies the game's pure logical placement contract to any Studio host.
 * @param {object} options Actor/class, explicit rig table, selection, native size and movement.
 * @returns {object|null} Placement, neutral camera reference and requested raster; null if unsupported.
 */
export function PlaceSpriteStudioFrame(options)
{
    const source = draftSource(options);
    const inherited = ResolveSpriteRigSelection({ ...options, source });
    const classId = options.classId || inherited.rig?.classId || options.actorId;
    const frames = PlayerFramesForClass(classId);
    if (!frames)
    {
        return null;
    }
    const selection = options.reference ? ResolveSpriteRigSelection({
        ...options,
        classId,
        groupId: undefined,
        trigger: preview.readyPose,
        source,
    }) : inherited;
    const hostGroup = !options.reference && options.groupId && options.group
        ? NormalizeSpriteRigGroup(options.groupId, options.group) : null;
    const rig = selection.rig;
    const group = selection.group || hostGroup;
    const frameIndex = options.reference ? preview.defaultFrameIndex
        : options.frameIndex ?? preview.defaultFrameIndex;
    const hostFrame = !options.reference && options.frame
        ? NormalizeSpriteRigGroup(undefined, { frames: [options.frame] })
            .frames[preview.defaultFrameIndex] : null;
    const overrideFrame = group?.frames[frameIndex] || hostFrame;
    const explicitFile = options.reference ? undefined : options.file || options.frame?.file;
    const selectedPath = explicitFile || overrideFrame?.file || frames.ready.path;
    const knownFrames = KnownPlayerFrames();
    const path = CanonicalPlayerFramePath(selectedPath, knownFrames);
    const calibration = playerFrameCalibration(path);
    const frame = ResolvePlayerFrame({ path, frames: knownFrames, calibration, nativeSize: options.nativeSize });
    const ready = frames[preview.readyPose];
    const idleCalibration = playerFrameCalibration(ready.path);
    const referenceHeight = PlayerReferenceBodyHeight({
        frame: ready,
        calibration: idleCalibration,
        landmarks: COMBAT_BODY_LANDMARKS[ready.path],
    });
    const placement = PlacePlayerFrame({
        frame,
        calibration,
        rig,
        group,
        overrideFrame,
        floor,
        nativeSize: options.nativeSize,
        movement: options.movement,
        referenceBodyHeight: referenceHeight,
        idleCalibrationScale: idleCalibration?.scale || preview.identityScale,
    });
    const requestedPath = options.rasterTier === preview.mobileTier && frame.lite
        ? frame.lite : path;
    return {
        ...placement,
        frame,
        rig,
        group,
        frameIndex,
        hostGroup: !selection.group && Boolean(hostGroup),
        durations: group ? ComputeWeightedFrameDurations(group.frames, options.targetDurationMs) : [],
        requestedPath,
        fallbackPath: path,
        envelope: PlayerFrameEnvelope(frame, placement),
        reference: { path: ready.path, height: referenceHeight, floor },
        outerScale: rig?.combatScale || preview.identityScale,
    };
}
