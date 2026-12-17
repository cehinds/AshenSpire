import config from './alternativeCardStageHelpersConfig.json' with { type: 'json' };
import sourceStageConfig from '../playerSourceStageConfig.json' with { type: 'json' };
import { playerPlacementRules as placementRules } from '../../content/generated/playerPlacementRules.js';
import { ArmourClipRules } from '../../model/armourClips.js';
import { CARD_ANIMATION_ALIASES, cardSequenceTiming } from '../../model/cardAnimationFamily.js';
import { selectedWeaponSequence } from '../../model/selectedWeaponSequences.js';
import { ComputeWeightedFrameDurations } from '../../model/spriteRigOverrides.js';
import { PlacePlayerFrame, PlayerFrameEnvelope } from './PlayerFramePlacement.js';
import { PlayerSourceImage, PlayerSourceResource } from './PlayerSourceResource.js';

const cached = new Map();

/**
 * Loads and caches a character image URL across alternative card stages.
 * @param {string} url Image URL to decode.
 * @returns {{ image: HTMLImageElement, ready: Promise<HTMLImageElement> }} Cached handle.
 */
export function LoadAlternativeStageImage(url)
{
    if (!cached.has(url))
    {
        const image = new Image();
        const ready = new Promise((resolve, reject) =>
        {
            image.onload = () => resolve(image);
            image.onerror = () =>
            {
                cached.delete(url);
                reject(new Error(config.loadErrorMessage));
            };
        });
        image.src = url;
        cached.set(url, { image, ready });
    }
    return cached.get(url);
}

/**
 * Projects a normalized body box into the aura renderer's base cache key.
 * @param {object} box Normalized placement box.
 * @returns {{ x: number, y: number, width: number, height: number }} Cache base box.
 */
export function AuraBase(box)
{
    return {
        x: box.left,
        y: box.top,
        width: box.width,
        height: box.height,
    };
}

/**
 * Resolves the resting pose name for the given rest state and held stance.
 * @param {object} options Rest state, stance, pilot frames, and selected stances.
 * @returns {string} Active rest pose key.
 */
export function ResolveAlternativeRestPose({
    heldRest,
    heldStance,
    pilotFrames,
    selected,
})
{
    if (heldRest === config.defeatedRest)
    {
        return config.defeatedRest;
    }
    if (heldStance)
    {
        return config.stancePrefix + heldStance;
    }
    if (heldRest === config.counterRest)
    {
        return pilotFrames ? config.pilotCounterPose : selected.stances.counter;
    }
    if (config.guardRests.includes(heldRest))
    {
        return config.guardBracePose;
    }
    return config.readyPose;
}

/**
 * Computes total and impact durations from a sequence's frame duration array.
 * @param {object} sequence Override sequence with durations and impact index.
 * @returns {{ totalMs: number, impactMs: number }} Sequence timing summary.
 */
export function OverrideSequenceTiming(sequence)
{
    const zero = placementRules.preview.zero;
    return {
        totalMs: sequence.durations.reduce((sum, ms) => sum + ms, zero),
        impactMs: sequence.durations.slice(zero, sequence.impact)
            .reduce((sum, ms) => sum + ms, zero),
    };
}

/**
 * Reserves an action sequence and returns its single-use play/cancel handle.
 * @param {object} options Stage state, action trigger, speed, and ownership callbacks.
 * @returns {object|null} Frozen reservation handle or null when unavailable.
 */
export function ReserveAlternativeStageAction({
    action,
    speed,
    disposed,
    still,
    reducedMotion,
    rest,
    stance,
    pilotFrames,
    family,
    overrideSequence,
    acquireOwner,
    releaseOwner,
    startAction,
    commitSources,
})
{
    if (disposed || still || reducedMotion || rest === placementRules.defeatedTrigger)
    {
        return null;
    }
    const key = CARD_ANIMATION_ALIASES[action] || action;
    const custom = overrideSequence(key, speed?.lungeMs, speed?.minFrameMs);
    let sequence = custom || family.sequences[key];
    if (!sequence)
    {
        return null;
    }
    if (
        pilotFrames && !custom && key === sourceStageConfig.counterPrepare
        && stance === sourceStageConfig.evadeStance
    )
    {
        sequence = { ...sequence, poses: [sourceStageConfig.evadePose] };
    }
    sequence = structuredClone(sequence);
    const timing = custom
        ? OverrideSequenceTiming(sequence)
        : cardSequenceTiming(sequence, speed);
    if (!(timing?.totalMs > placementRules.preview.zero))
    {
        return null;
    }
    const owner = acquireOwner(sourceStageConfig.owners.reservation, sequence);
    owner.reserved = true;
    let consumed = false;
    return Object.freeze({
        timing,
        play(ms = timing.totalMs, aura = [])
        {
            if (consumed || owner.released)
            {
                return false;
            }
            consumed = true;
            owner.reserved = false;
            return startAction(key, sequence, ms, aura, owner);
        },
        cancel()
        {
            if (!consumed)
            {
                consumed = true;
                releaseOwner(owner);
                commitSources();
            }
        },
    });
}

/**
 * Creates a contact cue controller for an active sequence awaiting impact.
 * @param {object} options Active action, stage predicates, and paint/wake callbacks.
 * @returns {object|null} Contact cue handle or null when unavailable.
 */
export function CreateAlternativeContactCue({
    action,
    still,
    reducedMotion,
    isActive,
    advanceToContact,
    remainingMs,
})
{
    if (!action?.sequence.contactCue || still || reducedMotion)
    {
        return null;
    }
    const sequence = action.sequence;
    const timing = OverrideSequenceTiming(sequence);
    action.contactMs = timing.impactMs / timing.totalMs * action.duration;
    action.awaitContact = true;
    return {
        contact()
        {
            if (!isActive(action) || !action.awaitContact)
            {
                return false;
            }
            action.awaitContact = false;
            advanceToContact(action.contactMs);
            return true;
        },
        remainingMs: () => remainingMs(action),
    };
}

/**
 * Builds the initial original-resource lookup map for the player source controller.
 * @param {object} options Initial frames/effects, decoded images, and defeated frame.
 * @returns {object} Map of canonical paths to image handles.
 */
export function CollectOriginalStageResources({
    initialFrames,
    initialEffects,
    originalImages,
    down,
    defeatedFrame,
})
{
    const originals = Object.fromEntries(
        Object.entries({ ...initialFrames, ...initialEffects })
            .filter(([name]) => originalImages.has(name))
            .map(([name, frame]) => [frame.path, { image: originalImages.get(name) }]),
    );
    if (down && defeatedFrame)
    {
        originals[defeatedFrame.path] = { image: down };
    }
    return originals;
}

/**
 * Formats the positioned canvas CSS text for the active stage scale and padding.
 * @param {object} options Canvas dimensions, scale, and padding offsets.
 * @returns {string} CSS text for the stage canvas element.
 */
export function FormatStageCanvasStyle({ width, height, scale, leftPadding, topPadding })
{
    const leftOffset = (placementRules.stageRoot[config.leftIndex] + leftPadding) * scale;
    const topOffset = config.stageHeightPx - (placementRules.stageFloor + topPadding) * scale;
    return config.canvasStylePrefix + (width * scale)
        + config.canvasStyleHeight + (height * scale)
        + config.canvasStyleLeft + leftOffset
        + config.canvasStyleTop + topOffset
        + config.canvasStyleSuffix;
}

/**
 * Preloads the initial stage frames and effects into the original image cache.
 * @param {object} options Frames, effects, URL resolver, target map, and disposal check.
 * @returns {Promise<{ disposed: boolean, failed: boolean }>} Settlement outcome.
 */
export async function PreloadInitialStageImages({
    initialFrames,
    initialEffects,
    alternativeArtUrl,
    originalImages,
    isDisposed,
    playback = null,
})
{
    const motion = playback?.preload({ progressive: true });
    const sources = playback
        ? { [config.readyPose]: initialFrames[config.readyPose] }
        : { ...initialFrames, ...initialEffects };
    const results = await Promise.allSettled(
        Object.entries(sources).map(async ([name, frame]) =>
        {
            const image = await LoadAlternativeStageImage(alternativeArtUrl(frame.path)).ready;
            if (!isDisposed())
            {
                originalImages.set(name, image);
            }
        }),
    );
    const score = await motion;
    if (score)
    {
        results.push(...score);
    }
    return {
        disposed: isDisposed(),
        failed: results.some(result => result.status === config.rejectedStatus),
    };
}

/**
 * Starts detached background loads for optional hurt and defeated rasters.
 * @param {object} options URLs, fallback resolver, disposal check, and load callbacks.
 */
export function StartOptionalStageArtLoads({
    hurtUrl,
    defeatedUrl,
    builtInFor,
    isDisposed,
    onHurt,
    onDefeated,
})
{
    if (hurtUrl)
    {
        LoadAlternativeStageImage(hurtUrl).ready.catch(error =>
        {
            const fallback = builtInFor(hurtUrl);
            if (!fallback)
            {
                throw error;
            }
            return LoadAlternativeStageImage(fallback).ready;
        }).then(image =>
        {
            if (!isDisposed())
            {
                onHurt(image);
            }
        }).catch(() =>
        {});
    }
    if (defeatedUrl)
    {
        LoadAlternativeStageImage(defeatedUrl).ready.then(image =>
        {
            if (!isDisposed())
            {
                onDefeated(image);
            }
        }).catch(() =>
        {});
    }
}

/**
 * Updates placeholder/error attributes on the stage element after an initial preload attempt.
 * @param {object} options Stage element, failure flag, retry callback, and placeholder hooks.
 */
export function ApplyStagePreloadState({
    el,
    failed,
    retry,
    markArtPlaceholder,
    artPlaceholderAttr,
})
{
    if (failed)
    {
        el.dataset.artError = config.loadErrorMessage;
        markArtPlaceholder(el, retry);
        return;
    }
    delete el.dataset.artError;
    el.removeAttribute(artPlaceholderAttr);
    delete el.ashenRestoreArt;
}

/**
 * Resolves the active override frame, stock frame, and image source for a non-defeated paint pass.
 * @param {object} options Stage view, pose state, and frame lookup helpers.
 * @returns {object} Resolved source, frame, override metadata, and hurt frame if clipping.
 */
export function ResolveActiveStageSource({
    pose,
    viewImages,
    viewOverrides,
    sourceFrames,
    heldOverride,
    restPosePath,
    playing,
    bodyReaction,
    heldBookend,
    sampledIndex,
    clipping,
    hurt,
    hurtPlacement,
    frameForPath,
})
{
    const stockFrame = viewImages.has(pose) ? sourceFrames[pose] : sourceFrames[config.readyPose];
    const heldPath = heldOverride?.frames[config.zero]?.file || restPosePath;
    const sameHeldImage = stockFrame?.path === heldPath;
    const activeOverride = bodyReaction
        ? bodyReaction.sequence.overrideGroup
        : playing?.sequence.overrideGroup
            || (!playing || heldBookend || sameHeldImage ? heldOverride : null);
    const usesSequenceIndex = Boolean(
        activeOverride && (bodyReaction?.sequence.overrideGroup || playing?.sequence.overrideGroup),
    );
    const overrideFrame = usesSequenceIndex
        ? activeOverride.frames[sampledIndex]
        : activeOverride?.frames[config.zero];
    const custom = overrideFrame && viewOverrides.get(overrideFrame.file);
    const frame = custom ? frameForPath(overrideFrame.file) : stockFrame;
    const image = custom || viewImages.get(pose) || viewImages.get(config.readyPose);
    const source = clipping ? hurt : image;
    const logicalSize = placementRules.logicalSize[config.leftIndex];
    const hurtFrame = clipping
        ? {
            path: hurtPlacement.file,
            size: [logicalSize, logicalSize],
            placementScale: hurtPlacement.scale,
            drawOffset: [
                placementRules.drawOffset[config.leftIndex] + hurtPlacement.dx,
                hurtPlacement.dy,
            ],
        }
        : null;
    return {
        source,
        frame,
        custom,
        activeOverride,
        overrideFrame,
        hurtFrame,
        frameIndex: usesSequenceIndex ? sampledIndex : config.zero,
    };
}

/**
 * Resolves a finite body reaction sequence and duration for reactPose.
 * @param {object} options Reaction kind, duration hint, prepared overrides, and loaded images.
 * @returns {{ sequence: object, duration: number }|null} Playable reaction plan or null.
 */
export function ResolveReactPosePlan({
    kind,
    ms,
    disposed,
    rest,
    still = false,
    reducedMotion = false,
    playback = null,
    preparedReactions,
    overrideSequence,
    pilotFrames,
    images,
})
{
    if (disposed || rest === config.defeatedRest)
    {
        return null;
    }
    const block = Boolean(playback && kind === ArmourClipRules.guard.reaction);
    if (block && (still || reducedMotion))
    {
        return null;
    }
    if (!block && !config.reactionKinds.includes(kind))
    {
        return null;
    }
    const custom = preparedReactions.has(kind)
        ? preparedReactions.get(kind)
        : overrideSequence(kind, ms);
    preparedReactions.delete(kind);
    const sequence = custom || (block || pilotFrames ? selectedWeaponSequence(kind) : null);
    if (!sequence || (!custom && !block && !sequence.poses.every(pose => images.has(pose))))
    {
        return null;
    }
    const duration = custom
        ? OverrideSequenceTiming(custom).totalMs
        : Number.isFinite(ms) && ms > config.zero
        ? ms
        : placementRules.defaultReactionMs;
    return { sequence, duration };
}

/**
 * Computes the contact timestamp (ms) for an active pilot or contact-cued sequence.
 * @param {object} playing Active playing state.
 * @returns {number|null} Contact timestamp in milliseconds, or null when not applicable.
 */
export function ContactTimestampMs(playing)
{
    if (!playing?.sequence.pilot && !playing?.sequence.contactCue)
    {
        return null;
    }
    const timing = OverrideSequenceTiming(playing.sequence);
    return timing.impactMs / timing.totalMs * playing.duration;
}

/**
 * Computes initial stage metrics and canvas padding from the assembled player family.
 * @param {object} options Assembly pieces, reference body height, and ready landmarks.
 * @returns {object} Initial stage dimensions, scale, ratios, and canvas padding.
 */
export function ComputeInitialStageMetrics({
    family,
    pilotFrames,
    classSmash,
    frames,
    bodyHeight,
    readyBody,
    playback = null,
})
{
    const {
        stageHeightPx,
        readyCenterPx,
        doubleFactor,
        zero,
        leftIndex,
        topIndex,
        rightIndex,
        baseCanvasWidth,
        baseCanvasHeight,
        sweepContactPose,
        sweepHorizontalMargin,
    } = config;
    const height = placementRules.stageRoot[topIndex] - family.frames.ready.bounds[topIndex];
    const scale = stageHeightPx / height;
    const bodyHeightRatio = readyBody
        ? String(bodyHeight * scale / stageHeightPx)
        : null;
    const frameList = Object.values(frames);
    const minTop = Math.min(...frameList.map(frame => (frame.stageBounds || frame.bounds)[topIndex]));
    const maximumHeightRatio = String((placementRules.stageRoot[topIndex] - minTop) / height);
    const readyBounds = family.frames.ready.bounds;
    // A narrow legacy outfit can underestimate the reach of a Score cape.
    // Reserve a square around the anchor for the phone's screen-edge clamp.
    const authoredWidth = Math.max(
        readyCenterPx - readyBounds[leftIndex],
        readyBounds[rightIndex] - readyCenterPx,
    ) * doubleFactor * scale;
    const width = playback
        ? Math.max(authoredWidth, ArmourClipRules.baseHeight)
        : authoredWidth;
    const idleWidthRatio = String(width / stageHeightPx);
    let maximumWidthRatio = null;
    if (pilotFrames || classSmash)
    {
        const maxReach = Math.max(
            ...Object.values(pilotFrames || classSmash.frames).map(frame =>
            {
                const bounds = frame.stageBounds || frame.bounds;
                const center = frame.stageBounds
                    ? placementRules.stageRoot[leftIndex]
                    : readyCenterPx;
                return Math.max(
                    center - bounds[leftIndex],
                    bounds[rightIndex] - center,
                ) * doubleFactor;
            }),
        );
        maximumWidthRatio = String(maxReach / height);
    }
    const topPadding = Math.max(playback ? ArmourClipRules.extraTop : zero, -minTop);
    const horizontalMargin = playback
        ? ArmourClipRules.extraSide
        : pilotFrames?.[sweepContactPose] ? sweepHorizontalMargin : zero;
    const minLeft = Math.min(
        ...frameList.map(frame => (frame.stageBounds || frame.bounds)[leftIndex]),
    );
    const maxRight = Math.max(
        ...frameList.map(frame => (frame.stageBounds || frame.bounds)[rightIndex]),
    );
    const leftPadding = Math.max(zero, horizontalMargin - minLeft);
    const rightPadding = Math.max(zero, maxRight - (baseCanvasWidth - horizontalMargin));
    return {
        height,
        scale,
        width,
        bodyHeightRatio,
        maximumHeightRatio,
        idleWidthRatio,
        maximumWidthRatio,
        horizontalMargin,
        topPadding,
        leftPadding,
        rightPadding,
        canvasWidth: baseCanvasWidth + leftPadding + rightPadding,
        canvasHeight: baseCanvasHeight + topPadding
            + (playback ? ArmourClipRules.extraBottom : zero),
    };
}

function isArmourClipGroup(group)
{
    const triggers = group?.triggers || [];
    return triggers.length > config.zero
        && triggers.every(trigger =>
            config.armourWeightPrefixes.some(prefix => trigger.startsWith(prefix))
        );
}

/**
 * Preloads custom override rasters for a rig, falling back from lite to full when needed.
 * @param {object} options Rig, tier, caches, loaders, and disposal predicate.
 * @returns {Promise<void>} Resolves once all override loads settle.
 */
export async function PreloadAlternativeStageOverrides({
    rig,
    tier,
    calibrationFor,
    alternativeArtUrl,
    load,
    isDisposed,
    overridePending,
    overrideSources,
    overrideImages,
    overrideRasters,
})
{
    const rasterUrl = path =>
        path.startsWith(config.dataUrlPrefix) ? path : alternativeArtUrl(path);
    const paths = [
        ...new Set(
            Object.values(rig?.groups || {})
                .filter(group => !isArmourClipGroup(group))
                .flatMap(group => (group.frames || []).map(frame => frame.file).filter(Boolean)),
        ),
    ];
    await Promise.allSettled(paths.map(path =>
    {
        const calibration = calibrationFor(path);
        const lite = calibration?.authoredFrame?.lite;
        const rasterPath = tier === placementRules.lightArtTier && lite
            ? lite
            : path;
        const url = rasterUrl(rasterPath);
        const fullUrl = rasterUrl(path);
        if (!overridePending.has(path) || overrideSources.get(path) !== url)
        {
            overrideSources.set(path, url);
            const pending = (async () =>
            {
                let image;
                let loadedPath = rasterPath;
                try
                {
                    image = await load(url).ready;
                }
                catch (error)
                {
                    if (url === fullUrl)
                    {
                        throw error;
                    }
                    image = await load(fullUrl).ready;
                    loadedPath = path;
                }
                if (isDisposed() || overrideSources.get(path) !== url)
                {
                    return;
                }
                overrideImages.set(path, image);
                if (calibration?.authoredFrame)
                {
                    overrideRasters.set(path, {
                        canonicalPath: path,
                        requestedPath: rasterPath,
                        path: loadedPath,
                        url: image.currentSrc || image.src
                            || (loadedPath === path ? fullUrl : url),
                        sha256: loadedPath === lite
                            ? calibration.rasterVariants?.lite?.sha256
                            : calibration.exportSha256,
                        fallback: loadedPath !== rasterPath,
                    });
                }
            })()
                .catch(() =>
                {
                    if (overrideSources.get(path) === url)
                    {
                        overridePending.delete(path);
                        overrideSources.delete(path);
                    }
                });
            overridePending.set(path, pending);
        }
        return overridePending.get(path);
    }));
}

/**
 * Builds an authored override sequence when every frame in the trigger group is loaded.
 * @param {object} options Action trigger, timing bounds, group, and loaded image map.
 * @returns {object|null} Sequence descriptor or null if the group is unavailable.
 */
export function BuildAlternativeOverrideSequence({
    action,
    totalMs,
    minFrameMs,
    group,
    loaded,
})
{
    if (!group?.frames.every(frame => loaded.has(frame.file)))
    {
        return null;
    }
    const durations = ComputeWeightedFrameDurations(group.frames, totalMs, minFrameMs);
    const impact = group.frames.findIndex(frame => frame.isContact);
    return {
        poses: group.frames.map(frame => frame.file),
        durations,
        impact: Math.max(config.zero, impact),
        travel: group.frames.map(() => config.zero),
        hold: false,
        contactCue: true,
        overrideGroup: group,
        action,
    };
}

/**
 * Computes canvas padding, HUD head/keepout bounds, and geometry signature for the active stage.
 * @param {object} options Active view, rig, frames, sequences, and placement callbacks.
 * @returns {object} Computed geometry measurements and canvas dimensions.
 */
export function ComputeAlternativeStageGeometry({
    view,
    rig,
    family,
    heldFrames,
    frames,
    overrideImages,
    triggerGroup,
    frameForPath,
    calibrationFor,
    playing,
    bodyReaction,
    preparedActions,
    preparedReactions,
    bodyHeight,
    readyCalibration,
    horizontalMargin,
    height,
    playback = null,
})
{
    const {
        zero,
        one,
        doubleFactor,
        leftIndex,
        baseCanvasWidth,
        baseCanvasHeight,
    } = config;
    const keys = new Set([
        config.readyPose,
        config.guardBracePose,
        ...Object.keys(heldFrames).map(stance => config.stancePrefix + stance),
        ...Object.values(family.sequences).flatMap(sequence => sequence.poses),
        ...config.reactionKinds.flatMap(kind => selectedWeaponSequence(kind)?.poses || []),
    ]);
    const entries = [...keys].filter(key => frames[key]).map(key => ({ frame: frames[key] }));
    for (const sequence of Object.values(family.sequences))
    {
        sequence.poses.forEach((key, index) =>
        {
            const frame = frames[key];
            if (!frame)
            {
                return;
            }
            for (
                const travel of [
                    sequence.travel?.[index] || zero,
                    sequence.travel?.[index + one] || zero,
                ]
            )
            {
                entries.push({ frame, movement: [travel, zero] });
            }
        });
    }
    const loadedOverrides = view?.overrideImages || overrideImages;
    for (const raw of Object.values(rig?.groups || {}))
    {
        if (isArmourClipGroup(raw))
        {
            continue;
        }
        const trigger = raw.triggers?.[zero];
        const group = triggerGroup(trigger);
        if (!group?.frames.every(frame => loadedOverrides.has(frame.file)))
        {
            continue;
        }
        for (const overrideFrame of group.frames)
        {
            entries.push({ frame: frameForPath(overrideFrame.file), group, overrideFrame });
        }
    }
    const reservedGroups = [
        playing?.sequence.overrideGroup,
        bodyReaction?.sequence.overrideGroup,
        ...[...preparedActions.values(), ...preparedReactions.values()].map(sequence =>
            sequence?.overrideGroup
        ),
    ];
    for (const group of reservedGroups.filter(Boolean))
    {
        for (const overrideFrame of group.frames)
        {
            entries.push({ frame: frameForPath(overrideFrame.file), group, overrideFrame });
        }
    }
    const rootX = placementRules.stageRoot[leftIndex];
    const presentations = entries.map(({ frame, group, overrideFrame, movement }) => ({
        frame,
        placement: PlacePlayerFrame({
            frame,
            calibration: calibrationFor(frame.path),
            floor: [rootX, placementRules.stageFloor],
            rig,
            group,
            overrideFrame,
            movement,
            referenceBodyHeight: bodyHeight,
            idleCalibrationScale: readyCalibration?.scale || one,
        }),
    }));
    const envelopes = presentations.map(({ frame, placement }) =>
        PlayerFrameEnvelope(frame, placement)
    );
    const headPoints = presentations.map(entry => entry.placement.head).filter(Boolean);
    const selectedPaths = [...new Set(entries.map(entry => entry.frame.path))];
    const annotatedPaths = new Set(
        presentations.filter(entry => entry.placement.head)
            .map(entry => entry.frame.path),
    );
    const hudHeadCoverage = {
        paths: selectedPaths.length,
        annotated: annotatedPaths.size,
        missing: selectedPaths.filter(path => !annotatedPaths.has(path)),
    };
    const topPadding = Math.max(
        playback ? ArmourClipRules.extraTop : zero,
        Math.ceil(-Math.min(...envelopes.map(box => box.top))),
    );
    const leftPadding = Math.max(
        zero,
        Math.ceil(horizontalMargin - Math.min(...envelopes.map(box => box.left))),
    );
    const rightPadding = Math.max(
        zero,
        Math.ceil(Math.max(...envelopes.map(box => box.right)) - baseCanvasWidth + horizontalMargin),
    );
    const nextWidth = baseCanvasWidth + leftPadding + rightPadding;
    const nextHeight = Math.ceil(Math.max(baseCanvasHeight, ...envelopes.map(box => box.bottom)))
        + topPadding + (playback ? ArmourClipRules.extraBottom : zero);
    const reach = Math.max(
        ...envelopes.flatMap(box => [rootX - box.left, box.right - rootX]),
    );
    const hudHeadY = headPoints.length
        ? Math.min(...headPoints.map(head => head.y - (head.uncertainty || zero))) + topPadding
        : null;
    const hudKeepout = {
        left: Math.min(...envelopes.map(box => box.left)) + leftPadding,
        right: Math.max(...envelopes.map(box => box.right)) + leftPadding,
        top: Math.min(...envelopes.map(box => box.top)) + topPadding,
        bottom: Math.max(...envelopes.map(box => box.bottom)) + topPadding,
    };
    const geometryKey = JSON.stringify([
        hudHeadY,
        hudKeepout,
        hudHeadCoverage,
        nextWidth,
        nextHeight,
        view?.rigRevision,
        view?.source?.revision,
    ]);
    return {
        topPadding,
        leftPadding,
        rightPadding,
        nextWidth,
        nextHeight,
        hudHeadY,
        hudKeepout,
        hudHeadCoverage,
        maximumWidthRatio: String(reach * doubleFactor / height),
        geometryKey,
    };
}

/**
 * Projects a committed source context into a stage render view.
 * @param {object} options Context, fallback render view, and override caches.
 * @returns {object} Stage view with resolved image maps.
 */
export function BuildAlternativeSourceView({
    context,
    renderView,
    overrideImages,
    overrideRasters,
})
{
    const borrowed = context.presentationResources;
    const view = {
        source: context,
        rig: context.presentation?.rig === undefined
            ? renderView.rig
            : context.presentation.rig,
        rigRevision: context.presentation?.rigRevision ?? renderView.rigRevision,
        overrideImages: borrowed?.images || new Map(overrideImages),
        overrideRasters: borrowed?.rasters || new Map(overrideRasters),
        images: new Map(),
        tier: context.rasterTier,
    };
    const aliases = { ...context.assembly.frames, ...context.assembly.selected?.effects };
    for (const [name, frame] of Object.entries(aliases))
    {
        const image = PlayerSourceImage(PlayerSourceResource(view.source, frame, view.tier));
        if (image)
        {
            view.images.set(name, image);
        }
    }
    return view;
}

/**
 * Attaches override, HUD, motion, reaction, raster, and source-context metadata to a painted art receipt.
 * @param {object} options Art receipt and active stage state.
 * @returns {object} Enriched art receipt.
 */
export function DescribeAlternativeStageArt({
    art,
    classId,
    view,
    group = null,
    frame = null,
    index = config.zero,
    actionTravel = config.zero,
    recoil = config.zero,
    bodyReaction,
    playing,
    hudHeadY,
    hudHeadCoverage,
    hudKeepout,
    flashAt,
    flashElapsed,
    holdUntil,
    flashMs,
    calibrationFor,
})
{
    const rig = view.rig;
    const raster = view.overrideRasters.get(art.receipt.path);
    if (raster)
    {
        art.receipt.raster = {
            ...raster,
            native: [art.image.naturalWidth, art.image.naturalHeight],
        };
    }
    Object.assign(art.receipt.override, {
        actorId: classId,
        classId: rig?.classId || classId,
        inheritedFromClass: Boolean(rig?.inheritedFromClass),
        hasActorOverride: Boolean(rig?.hasActorOverride),
        groupInherited: group?.inherited ?? null,
        frameIndex: frame ? index : null,
        durationMs: frame?.durationMs ?? null,
        effectiveFrameDurationMs:
            (bodyReaction?.sequence.overrideGroup || playing?.sequence.overrideGroup)
                ? (bodyReaction?.sequence || playing?.sequence)?.durations[index]
                : null,
    });
    art.receipt.hud = { headY: hudHeadY, coverage: hudHeadCoverage, keepout: hudKeepout };
    art.receipt.motion = {
        actionTravel: [actionTravel, config.zero],
        hitRecoil: [recoil, config.zero],
        combined: [actionTravel + recoil, config.zero],
    };
    art.receipt.reaction = {
        hitActive: flashAt !== null,
        kind: bodyReaction?.kind,
        elapsed: flashElapsed,
        poseElapsed: bodyReaction?.elapsed,
        holdUntil,
        hitDurationMs: flashMs,
        poseDurationMs: bodyReaction?.duration,
        playingAction: playing?.action,
    };
    const frameResource = PlayerSourceResource(view?.source, {
        path: art.receipt.path,
        lite: calibrationFor(art.receipt.path)?.rasterVariants?.lite?.path,
    }, view?.tier);
    if (!raster && frameResource?.receipt?.verified?.sha256)
    {
        const verified = frameResource.receipt;
        art.receipt.raster = {
            canonicalPath: verified.identity.canonicalPath,
            requestedPath: verified.identity.path,
            path: verified.identity.path,
            url: verified.identity.url,
            sha256: verified.verified.sha256,
            native: verified.verified.nativeSize,
            fallback: false,
        };
    }
    art.receipt.sourceContext = {
        revision: view.source?.revision,
        mode: view.source?.mode,
        tier: view.tier,
        sets: view.source?.plan?.sets.map(set => set.id) || [],
    };
    return art;
}
