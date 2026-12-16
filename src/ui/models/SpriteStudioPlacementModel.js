import { COMBAT_BODY_LANDMARKS } from '../../content/combatBodyLandmarks.js';
import { PlayerFrameCalibration as playerFrameCalibration } from './PlayerFrameCalibration.js';
import { ResolvePlayerFrameCalibration } from '../../model/PlayerFrameCalibration.js';
import sourceConfig from './playerSourcePreviewConfig.json' with { type: 'json' };
import { PlayerPreviewDefaultFrame } from './PlayerSourcePreviewModel.js';
import { PlayerSourceImage, PlayerSourceResource } from './PlayerSourceResource.js';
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
    const authored = ResolveSpriteRigSelection({
        ...options,
        source: options.rigTable || stockRigs,
    });
    const classId = options.classId || inherited.rig?.classId || options.actorId;
    const frames = PlayerFramesForClass(classId);
    if (!frames)
    {
        return null;
    }
    const selection = options.reference
        ? ResolveSpriteRigSelection({
            ...options,
            classId,
            groupId: undefined,
            trigger: preview.readyPose,
            source,
        })
        : inherited;
    const hostGroup = !options.reference && options.groupId && options.group
        ? NormalizeSpriteRigGroup(options.groupId, options.group)
        : null;
    const rig = selection.rig;
    const virtualDefault = options.groupOrigin === sourceConfig.groupOrigins.virtual
        && !authored.group;
    const group = virtualDefault
        ? { ...options.group, ...options.draft?.group }
        : selection.group || hostGroup;
    const frameIndex = options.reference
        ? preview.defaultFrameIndex
        : options.frameIndex ?? preview.defaultFrameIndex;
    const context = options.sourceContext;
    const explicitFile = options.reference
        ? undefined
        : options.file || options.draft?.frame?.file || options.frame?.file
            || options.draft?.group?.frames?.[frameIndex]?.file;
    const preparedDefault = Boolean(
        context && (options.reference
            || (virtualDefault && !explicitFile)),
    );
    const hostFrame = !options.reference && options.frame
        ? NormalizeSpriteRigGroup(undefined, { frames: [options.frame] })
            .frames[preview.defaultFrameIndex]
        : null;
    const overrideFrame = group?.frames?.[frameIndex] || hostFrame;
    const selectedPath = explicitFile || overrideFrame?.file || frames.ready.path;
    const knownFrames = KnownPlayerFrames();
    const path = CanonicalPlayerFramePath(selectedPath, knownFrames);
    const selectedDefault = preparedDefault ? PlayerPreviewDefaultFrame(context, options) : null;
    const calibration = selectedDefault
        ? options.reference
            ? context.rawReady.calibration
            : ResolvePlayerFrameCalibration(context.calibration, selectedDefault.path)
        : context
        ? ResolvePlayerFrameCalibration(context.calibration, path)
        : playerFrameCalibration(path);
    const frame = selectedDefault || ResolvePlayerFrame({
        path,
        frames: knownFrames,
        calibration,
        nativeSize: options.nativeSize,
    });
    const resource = preparedDefault && selectedDefault
        ? PlayerSourceResource(context, frame)
        : null;
    const image = PlayerSourceImage(resource);
    const nativeSize = preparedDefault
        ? image ? [image.naturalWidth, image.naturalHeight] : undefined
        : options.nativeSize;
    const ready = context?.rawReady.frame || frames[preview.readyPose];
    const idleCalibration = context?.rawReady.calibration || playerFrameCalibration(ready.path);
    const referenceHeight = PlayerReferenceBodyHeight({
        frame: ready,
        calibration: idleCalibration,
        landmarks: context?.rawReady.landmarks || COMBAT_BODY_LANDMARKS[ready.path],
    });
    const placement = PlacePlayerFrame({
        frame,
        calibration,
        rig,
        group: preparedDefault && (options.reference || !options.draft?.group) ? null : group,
        overrideFrame: preparedDefault ? null : overrideFrame,
        floor,
        nativeSize,
        movement: options.movement,
        referenceBodyHeight: referenceHeight,
        idleCalibrationScale: idleCalibration?.scale || preview.identityScale,
    });
    const mobile = context
        ? context.rasterTier === rules.lightArtTier
        : options.rasterTier === preview.mobileTier;
    const requestedPath = mobile && frame.lite ? frame.lite : frame.path;
    return {
        ...placement,
        frame,
        rig,
        group,
        frameIndex,
        hostGroup: !selection.group && Boolean(hostGroup),
        durations: preparedDefault && !options.reference
            ? (options.group?.frames || []).map(entry => entry.durationMs)
            : group?.frames
            ? ComputeWeightedFrameDurations(group.frames, options.targetDurationMs)
            : [],
        requestedPath,
        fallbackPath: frame.path,
        preparedDefault,
        resource,
        image,
        sourceContext: context || null,
        envelope: PlayerFrameEnvelope(frame, placement),
        reference: { path: ready.path, height: referenceHeight, floor },
        outerScale: rig?.combatScale || preview.identityScale,
    };
}
