import { playerPlacementRules as placementRules } from '../content/generated/playerPlacementRules.js';
import { COMBAT_BODY_LANDMARKS } from '../content/combatBodyLandmarks.js';
import { PlacePlayerFrame, ResolvePlayerFrame, PlayerReferenceBodyHeight } from './models/PlayerFramePlacement.js';
import { CanonicalPlayerFramePath, KnownPlayerFrames } from './models/PlayerFrameCatalog.js';
import { PlayerFrameCalibration as playerFrameCalibration } from './models/PlayerFrameCalibration.js';
import {
    ApplyStagePreloadState,
    AuraBase as auraBase,
    BuildAlternativeOverrideSequence,
    BuildAlternativeSourceView,
    CollectOriginalStageResources,
    ComputeAlternativeStageGeometry,
    ComputeInitialStageMetrics,
    ContactTimestampMs,
    CreateAlternativeContactCue,
    DescribeAlternativeStageArt,
    FormatStageCanvasStyle,
    LoadAlternativeStageImage as load,
    OverrideSequenceTiming,
    PreloadAlternativeStageOverrides,
    PreloadInitialStageImages,
    ReserveAlternativeStageAction,
    ResolveActiveStageSource,
    ResolveAlternativeRestPose,
    ResolveReactPosePlan,
    StartOptionalStageArtLoads,
} from './models/AlternativeCardStageHelpers.js';
import { selectedWeaponSequence, selectedWeaponSequenceTiming } from '../model/selectedWeaponSequences.js';
import { sampleSequence, HURT_CLIP_MIN_MS } from '../model/alternativeCardAnimation.js';
import { alternativeArtUrl } from './alternativeArt.js';
import { auraFilter } from './combatAura.js';
import { createAlternativeAuraRenderer } from './alternativeAuraRenderer.js';
import { reducedMotionRequested } from './motion.js';
import { ResizeBox } from '../content/hitFx.js';
import { SampleBodyTrack } from '../model/hitReaction.js';
import { GatedHit } from './hitReactionGates.js';
import { liteRendering, FxOff, motionOff } from './performance.js';
import { DEFEATED_ART } from '../content/defeatedArt.js';
import {
  ComputeWeightedFrameDurations,
  GetActorSpriteRig,
  SPRITE_VISUAL_REFRESH_EVENT,
  SpriteRigRevision,
  ResolveSpriteRigGroupFromRig,
} from '../model/spriteRigOverrides.js';
import sourceStageConfig from './playerSourceStageConfig.json' with { type: 'json' };
import { ResolvePlayerFrameCalibration } from '../model/PlayerFrameCalibration.js';
import { CreateOriginalPlayerSourceContext } from './models/OriginalPlayerSourceContext.js';
import { CreatePlayerSourceController } from './services/PlayerSourceController.js';
import { PlayerSourceImage, PlayerSourceResource } from './models/PlayerSourceResource.js';
import { ResolvePlayerBookendPose } from './models/PlayerBookendPose.js';
import { playerHurtFrames } from '../content/playerHurtFrames.js';
import { assetUrl } from './assetmap.js';
import { ANIM_SPEEDS, getAnimSpeed } from './animationPace.js';
import { builtInFor, ART_SOURCE_EVENT } from './highResArt.js';
import { displaySceneryTier as commonDisplayArtTier } from './artTier.js';
import { markArtPlaceholder, ART_PLACEHOLDER_ATTR } from './artFallback.js';
import { warmImageBoundsWhenIdle } from './artBounds.js';
import { createPaintGate, paintSignature } from './paintSignature.js';

import { cardSequenceTiming, CARD_ANIMATION_ALIASES } from '../model/cardAnimationFamily.js';
import { ArmourClipRules, ArmourReactionFor } from '../model/armourClips.js';
import { CreateArmourPlayback, ArmourPlacement } from './armourPlayback.js';
import './liveOverlayBrowserHost.js';

/** Base armour actions with explicitly selected reviewed weapon attacks. */
export function createAlternativeCardStage(classId, {
    armourId, still = false, weaponProfile = null, smashProfile = null, sourceOptions = {},
} = {})
{
    const rawContext = CreateOriginalPlayerSourceContext({ classId, weaponProfile, smashProfile });
    if (!rawContext)
    {
        return null;
    }
    let { family, selected, pilotFrames, classSmash, heldFrames, frames } = rawContext.assembly;
    const createPlayback = () => CreateArmourPlayback(
        classId, armourId, file => load(alternativeArtUrl(file)).ready,
    );
    let playback = createPlayback();
    const initialFrames = frames;
    const initialEffects = selected.effects;
    const readyCalibration = rawContext.rawReady.calibration;
    const el = document.createElement('div');
    el.className = 'pose-stage painted-stage alternative-card-stage';
    // A still (Rendered-style) stage paints no canvas reaction; CSS tints it instead.
    if (still)
    {
        el.dataset.still = '';
    }
    el.dataset.animationSet = 'class-cards-' + classId;
    el.dataset.poseCoverage = 'card-actions';
    el.dataset.idleHeightRatio = '1';
    const readyBody = COMBAT_BODY_LANDMARKS[family.frames.ready.path];
    const bodyHeight = PlayerReferenceBodyHeight({
        frame: frames.ready,
        calibration: readyCalibration,
        landmarks: readyBody,
    });
    const metrics = ComputeInitialStageMetrics({
        family, pilotFrames, classSmash, frames, bodyHeight, readyBody, playback,
    });
    const { height, scale, width, horizontalMargin } = metrics;
    // The ready body's share of the 190 px stage: the battlefield sizes the player
    // by this head-to-feet body (combatSpriteGeometry), like every enemy.
    if (metrics.bodyHeightRatio)
    {
        el.dataset.bodyHeightRatio = metrics.bodyHeightRatio;
    }
    el.dataset.maximumHeightRatio = metrics.maximumHeightRatio;
    el.dataset.idleWidthRatio = metrics.idleWidthRatio;
    // Selected poses share one canvas scale and floor. Reserve their full reach
    // for the viewport edge clamp without shrinking the readable idle body.
    if (metrics.maximumWidthRatio)
    {
        el.dataset.maximumWidthRatio = metrics.maximumWidthRatio;
    }
    el.style.cssText =
        `position:relative;width:${width}px;height:190px;flex:none;overflow:visible;`;
    // Room to either side keeps the authored dash and aura inside the canvas.
    const canvas = document.createElement('canvas');
    let { topPadding, leftPadding, rightPadding } = metrics;
    canvas.width = metrics.canvasWidth;
    canvas.height = metrics.canvasHeight;
    canvas.setAttribute('aria-label', classId + ' base armour character');
    canvas.style.cssText = FormatStageCanvasStyle({
        width: canvas.width, height: canvas.height, scale, leftPadding, topPadding,
    });
    el.append(canvas);
    if (typeof canvas.getContext !== 'function')
    {
        return null;
    }
    // Action preparation deliberately materializes visible pixels before its clock.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx)
    {
        return null;
    }
    const mask = document.createElement('canvas');
    mask.width = mask.height = placementRules.logicalSize[0];
    const maskCtx = mask.getContext('2d');
    const originalImages = new Map();
    let images = originalImages;
    let auraRenderer = createAlternativeAuraRenderer({
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
    });
    const placeholder = document.createElement('span');
    placeholder.textContent = '';
    placeholder.hidden = true;
    placeholder.setAttribute('role', 'img');
    placeholder.setAttribute('aria-label', classId + ' character');
    placeholder.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    el.append(placeholder);
    const overrideImages = new Map();
    const overrideSources = new Map();
    const overrideRasters = new Map();
    const preparedActions = new Map();
    const preparedReactions = new Map();
    const reservations = new Set();
    let sourceController = null;
    let renderView = null;
    let hitOwner = null;
    let finishingOwner = null;
    let visualRefreshPending = false;
    let rigRefreshPending = false;
    let sourcePreparation = Promise.resolve(false);
    let hudHeadY = null, hudKeepout = null, hudHeadCoverage = null;
    let geometryRevision = 0, geometrySignature = null;

    const overridePending = new Map();
    const activeOwner = () => bodyReaction?.owner || playing?.owner || hitOwner || finishingOwner;
    const activeView = () => activeOwner()?.view || renderView;
    const calibrationFor = path =>
        activeView()?.source?.calibration
            ? ResolvePlayerFrameCalibration(activeView().source.calibration, path)
            : playerFrameCalibration(path);
    const triggerGroup = (trigger, view = activeView()) =>
        ResolveSpriteRigGroupFromRig({
            rig: view ? view.rig : GetActorSpriteRig(classId),
            trigger,
        }).group;
    const frameForPath = path =>
    {
        const image = (activeView()?.overrideImages || overrideImages).get(path);
        const knownFrames = KnownPlayerFrames();
        const canonicalPath = CanonicalPlayerFramePath(path, knownFrames);
        return ResolvePlayerFrame({
            path: canonicalPath,
            frames: knownFrames,
            calibration: playerFrameCalibration(canonicalPath),
            nativeSize: [image?.naturalWidth, image?.naturalHeight],
        });
    };
    function placeFrame(frame, image, movement = [0, 0], group = null, overrideFrame = null)
    {
        return PlacePlayerFrame({
            frame,
            calibration: overrideFrame
                ? playerFrameCalibration(frame.path)
                : calibrationFor(frame.path),
            nativeSize: [
                image?.naturalWidth || frame.rasterSize?.[0] || frame.size?.[0]
                || placementRules.logicalSize[0],
                image?.naturalHeight || frame.rasterSize?.[1] || frame.size?.[1]
                || placementRules.logicalSize[0],
            ],
            floor: [
                leftPadding + placementRules.stageRoot[0],
                topPadding + placementRules.stageFloor,
            ],
            rig: activeView() ? activeView().rig : GetActorSpriteRig(classId),
            group,
            overrideFrame,
            movement,
            referenceBodyHeight: bodyHeight,
            idleCalibrationScale: readyCalibration?.scale || 1,
        });
    }
    function restOverride()
    {
        const owner = activeOwner();
        const heldRest = owner?.rest ?? rest;
        const heldStance = owner ? owner.stance : stance;
        const trigger = heldRest === placementRules.defeatedTrigger
            ? heldRest
            : heldStance || (heldRest === 'idle' ? 'ready' : heldRest);
        const group = triggerGroup(trigger);
        const loaded = activeView()?.overrideImages || overrideImages;
        return group?.frames.every(frame => loaded.has(frame.file)) ? group : null;
    }
    async function preloadOverrides(rig = GetActorSpriteRig(classId), tier = commonDisplayArtTier())
    {
        return PreloadAlternativeStageOverrides({
            rig, tier, calibrationFor, alternativeArtUrl, load,
            isDisposed: () => disposed,
            overridePending, overrideSources, overrideImages, overrideRasters,
        });
    }
    function overrideSequence(action, totalMs = placementRules.defaultActionMs, minFrameMs = 0)
    {
        return BuildAlternativeOverrideSequence({
            action, totalMs, minFrameMs,
            group: triggerGroup(action),
            loaded: activeView()?.overrideImages || overrideImages,
        });
    }
    function refreshGeometry()
    {
        const view = activeView();
        const rig = view ? view.rig : GetActorSpriteRig(classId);
        const computed = ComputeAlternativeStageGeometry({
            view, rig, family, heldFrames, frames, overrideImages, triggerGroup, frameForPath,
            calibrationFor, playing, bodyReaction, preparedActions, preparedReactions, bodyHeight,
            readyCalibration, horizontalMargin, height, playback,
        });
        ({ topPadding, leftPadding, rightPadding, hudHeadY, hudKeepout, hudHeadCoverage } =
            computed);
        if (canvas.width !== computed.nextWidth || canvas.height !== computed.nextHeight)
        {
            canvas.width = computed.nextWidth;
            canvas.height = computed.nextHeight;
            auraRenderer.dispose();
            auraRenderer = createAlternativeAuraRenderer({
                canvasWidth: computed.nextWidth,
                canvasHeight: computed.nextHeight,
            });
        }
        canvas.style.cssText = FormatStageCanvasStyle({
            width: canvas.width, height: canvas.height, scale, leftPadding, topPadding,
        });
        el.dataset.hudHeadAnnotated = String(hudHeadCoverage.annotated);
        el.dataset.hudHeadMissing = String(hudHeadCoverage.missing.length);
        el.dataset.maximumWidthRatio = computed.maximumWidthRatio;
        if (geometrySignature !== computed.geometryKey)
        {
            geometrySignature = computed.geometryKey;
            geometryRevision += 1;
            el.dataset.geometryRevision = String(geometryRevision);
            if (globalThis.CustomEvent)
            {
                el.dispatchEvent(
                    new CustomEvent(placementRules.stageGeometryEvent, { bubbles: true }),
                );
            }
        }
    }
    async function preload()
    {
        const loaded = await PreloadInitialStageImages({
            initialFrames, initialEffects, alternativeArtUrl, originalImages,
            isDisposed: () => disposed, playback,
        });
        if (loaded.disposed)
        {
            return false;
        }
        ApplyStagePreloadState({
            el, failed: loaded.failed, retry: preload,
            markArtPlaceholder, artPlaceholderAttr: ART_PLACEHOLDER_ATTR,
        });
        await preloadOverrides();
        if (!sourceController)
        {
            renderView = captureView(renderView?.source);
            images = originalImages;
            placeholder.hidden = images.has('ready');
            refreshGeometry();
            paint(performance.now(), true);
        }
        else
        {
            void refreshSources();
        }
        if (!playback) warmBounds();
        if (playback?.moving()) wake();
        return !loaded.failed;
    }
    // The opaque box of each pose is read once per image and kept (artBounds). Reading them one per
    // idle slot after the artwork lands keeps those readbacks out of the first card play.
    const warmBounds = () =>
    {
        for (const name of Object.keys(frames))
        {
            warmImageBoundsWhenIdle(images.get(name));
        }
    };
    let down = null;
    // The hurt clip draws its own registered outfit art; until it loads the clip keeps the current pose.
    let hurt = null;
    const preserveHitPose =
        placementRules.hitReactionPolicies?.[classId] === placementRules.preserveCurrentPosePolicy;
    const hurtPlacement = preserveHitPose ? null : playerHurtFrames[classId] || null;
    // A detached loader must retry the built-in copy itself when a high-res file fails (highResArt.js).
    StartOptionalStageArtLoads({
        hurtUrl: hurtPlacement ? assetUrl(hurtPlacement.file) : null,
        defeatedUrl: DEFEATED_ART[classId]?.file ? assetUrl(DEFEATED_ART[classId].file) : null,
        builtInFor, isDisposed: () => disposed,
        onHurt: image => { hurt = image; paint(); },
        onDefeated: image => { down = image; paint(); },
    });
    // A hit reaction (red tint + knock-back) has its own clock: flashElapsed ms of
    // flashMs, advanced only outside hold-stop. flashAt is non-null while it runs.
    let pose = 'ready',
        rest = 'idle',
        stance = null,
        playing = null,
        elapsed = 0,
        last = 0,
        request = null,
        holdUntil = 0,
        flashAt = null,
        flashMs = 220,
        flashReaction = null,
        flashElapsed = 0,
        disposed = false;
    // A selected target reaction shares the RAF, but starts its own finite clock.
    // It overlays the body without replacing the action or last confirmed stance.
    let resources = [],
        reactionTimer = null,
        currentArt = null,
        bodyReaction = null,
        paintedLite = null;
    function imageOf(resource)
    {
        return PlayerSourceImage(resource);
    }
    function sourceResource(frame, view = activeView())
    {
        return PlayerSourceResource(view?.source, frame, view?.tier);
    }
    function captureView(source = renderView?.source)
    {
        return {
            source: source || { ...rawContext, resources: {} },
            rig: structuredClone(GetActorSpriteRig(classId)),
            rigRevision: SpriteRigRevision(),
            overrideImages: new Map(overrideImages),
            overrideRasters: new Map(overrideRasters),
            images: new Map(images),
            tier: commonDisplayArtTier(),
        };
    }
    function viewFromContext(context)
    {
        return BuildAlternativeSourceView({ context, renderView, overrideImages, overrideRasters });
    }
    function safeIdle()
    {
        return !playing && !bodyReaction && flashAt === null
            && holdUntil <= performance.now() && !reservations.size;
    }
    function commitSources()
    {
        if (safeIdle())
        {
            if (rigRefreshPending)
            {
                rigRefreshPending = false;
                renderView = {
                    ...renderView,
                    rig: structuredClone(GetActorSpriteRig(classId)),
                    rigRevision: SpriteRigRevision(),
                    overrideImages: new Map(overrideImages),
                    overrideRasters: new Map(overrideRasters),
                };
                refreshGeometry();
                paint(performance.now(), true);
            }
            if (!sourceController?.settle() && visualRefreshPending && !sourceController)
            {
                visualRefreshPending = false;
                renderView = captureView();
                refreshGeometry();
                paint(performance.now(), true);
            }
        }
    }
    function acquireOwner(kind, sequence)
    {
        const lease = sourceController?.acquire(kind);
        const owner = {
            controller: sourceController,
            lease,
            view: lease
                ? {
                    ...viewFromContext(lease.context),
                    rig: activeView().rig,
                    rigRevision: activeView().rigRevision,
                    overrideImages: new Map(activeView().overrideImages),
                    overrideRasters: new Map(activeView().overrideRasters),
                }
                : captureView(),
            rest,
            stance,
            sequence,
            released: false,
        };
        reservations.add(owner);
        return owner;
    }
    function releaseOwner(owner)
    {
        if (owner && !owner.released)
        {
            owner.released = true;
            reservations.delete(owner);
            owner.controller?.release(owner.lease);
        }
    }
    async function refreshSources()
    {
        if (!sourceController || disposed)
        {
            return false;
        }
        const rig = structuredClone(GetActorSpriteRig(classId));
        const rigRevision = SpriteRigRevision();
        const tier = commonDisplayArtTier();
        const prepared = preloadOverrides(rig, tier).then(() => ({
            images: new Map(overrideImages),
            rasters: new Map(overrideRasters),
        }));
        sourcePreparation = sourceController.refresh({
            presentationMetadata: { rig, rigRevision },
            presentationResources: prepared,
            rasterTier: tier,
        });
        return sourcePreparation;
    }
    function installSourceController()
    {
        if (disposed || sourceController)
        {
            return;
        }
        const originals = CollectOriginalStageResources({
            initialFrames, initialEffects, originalImages, down,
            defeatedFrame: rawContext.defeatedFrame,
        });
        sourceController = CreatePlayerSourceController({
            ...sourceOptions,
            originalContext: { ...rawContext, rasterTier: renderView.tier },
            originalResources: originals,
            presentationMetadata: { rig: renderView.rig, rigRevision: renderView.rigRevision },
            presentationResources: {
                images: new Map(overrideImages),
                rasters: new Map(overrideRasters),
            },
            canCommit: safeIdle,
            onReady: commitSources,
            onCommit: context =>
            {
                ({ family, selected, pilotFrames, classSmash, heldFrames, frames } =
                    context.assembly);
                renderView = viewFromContext(context);
                images = renderView.images;
                visualRefreshPending = false;
                refreshGeometry();
                paint(performance.now(), true);
            },
        });
        void refreshSources();
    }
    renderView = captureView();
    function describeArt(art, group = null, frame = null, index = 0, actionTravel = 0, recoil = 0)
    {
        return DescribeAlternativeStageArt({
            art, classId, view: activeView(), group, frame, index, actionTravel, recoil,
            bodyReaction, playing, hudHeadY, hudHeadCoverage, hudKeepout, flashAt,
            flashElapsed, holdUntil, flashMs, calibrationFor,
        });
    }
    const restPose = (owner = null) =>
        ResolveAlternativeRestPose({
            heldRest: owner ? owner.rest : rest,
            heldStance: owner ? owner.stance : stance,
            pilotFrames,
            selected,
        });
    // Effects off keeps the stance glow but holds it still: the resting glow of the held stance or
    // status, never the casting pulse (the action and its payment colours only tint while Effects is on).
    const filterFor = (frame, action, paid = resources, active = !!action) =>
        FxOff('glow')
            ? auraFilter('ready', ['defend', 'counter'].includes(rest) ? 'guard' : rest, [], false)
            : auraFilter(
                action === 'spell' ? 'power2' : frame,
                ['defend', 'counter'].includes(rest) ? 'guard' : rest,
                paid,
                active,
            );
    function notifyPaint()
    {
        if (globalThis.CustomEvent)
        {
            el.dispatchEvent(new CustomEvent(placementRules.stagePaintEvent));
        }
    }
    const paintGate = createPaintGate();
    function paint(now = performance.now(), materialize = false)
    {
        if (disposed)
        {
            return;
        }
        paintedLite = liteRendering() + '/' + FxOff('glow');
        let x = 0, effect = null, sampledIndex = 0, heldBookend = false;
        if (playing)
        {
            const sampled = sampleSequence(playing.sequence, elapsed, playing.duration, {
                reduced: reducedMotionRequested(),
            });
            sampledIndex = sampled.index;
            pose = playing.sequence.poses[sampled.index];
            const bookend = ResolvePlayerBookendPose(pose, {
                originPose: restPose(playing.owner),
                stance: playing.owner?.stance,
            });
            heldBookend = bookend.heldBookend;
            pose = bookend.pose;
            effect = playing.sequence.effects?.[sampled.index];
            x = ['attack', 'smash', 'sweep'].includes(playing.action) && !motionOff('attack')
                ? sampled.x
                : 0;
        }
        if (rest !== 'defeated' && bodyReaction)
        {
            const sampled = sampleSequence(
                bodyReaction.sequence,
                bodyReaction.elapsed,
                bodyReaction.duration,
                { reduced: still || reducedMotionRequested() || !ANIM_SPEEDS[getAnimSpeed()] },
            );
            sampledIndex = sampled.index;
            pose = bodyReaction.sequence.poses[sampled.index];
        }
        if (el.dataset.pose !== pose)
        {
            el.dataset.pose = pose;
        }
        // Static until something it shows changes (owner, 2026-11-06: the figure flickered because it was
        // redrawn). The same pixels are never cleared and drawn again; a clear plus a filtered draw can show
        // a blank frame on a phone GPU. Animations change this signature every frame, so they still paint.
        const lite = liteRendering(),
            off = FxOff('glow'),
            noFlash = !flashReaction?.blocks.flash;
        const flashing = flashAt !== null ? flashElapsed : -1;
        const view = activeView();
        const rig = view.rig;
        const rigRev = view.rigRevision;
        const viewImages = view.images;
        const viewOverrides = view.overrideImages;
        const sourceFrames = view.source?.assembly?.frames || frames;
        const sourceDownFrame = view.source?.defeatedFrame || rawContext.defeatedFrame;
        const sourceDown = imageOf(sourceResource(sourceDownFrame, view))
            || (sourceDownFrame?.path === rawContext.defeatedFrame?.path ? down : null);
        const customSequence = bodyReaction ? bodyReaction.sequence : playing?.sequence;
        const sequenceFrame = customSequence?.overrideGroup?.frames[sampledIndex];
        const transform = sequenceFrame
            ? [
                sequenceFrame.scale,
                sequenceFrame.offsetX,
                sequenceFrame.offsetY,
            ]
            : undefined;
        const motion = playback?.read({
            now, freeze: still || reducedMotionRequested(),
            quiet: FxOff('sparks') || document.body.classList.contains('reduce-flashes'),
            rest, playing, elapsed, bodyReaction,
            hurt: flashAt === null ? null : flashElapsed / flashMs, stance,
        });
        const sig = paintSignature({
            pose, studioFrame: motion?.file, x, effect, rest, stance, lite, off,
            reduced: reducedMotionRequested(), noFlash, flashing,
            action: playing?.sequence.action || playing?.action || '',
            resources: resources.join(','), loaded: viewImages.size,
            hurt: !!hurt, down: !!sourceDown, clip: !bodyReaction && flashAt !== null && !!hurt,
            rigRev, transform, sourceRevision: JSON.stringify(view.source?.revision), tier: view.tier,
        });
        const fresh = paintGate.changed(sig);
        if (!fresh && !materialize)
        {
            return;
        }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        currentArt = null;
        if (el.dataset.effect !== '')
        {
            el.dataset.effect = '';
        }
        if (motion)
        {
            el.dataset.scoreFrame = motion.file;
            el.dataset.scoreGroup = motion.group.label;
        }
        const defeatedOverride = pose === 'defeated' ? restOverride() : null;
        const defeatedOverrideFrame = defeatedOverride?.frames[0];
        const defeatedImage = viewOverrides.get(defeatedOverrideFrame?.file);
        if (!motion && pose === 'defeated' && (sourceDown || defeatedImage))
        {
            const image = defeatedImage || sourceDown;
            const frame = defeatedImage
                ? frameForPath(defeatedOverrideFrame.file)
                : sourceDownFrame;
            currentArt = {
                canvas,
                image,
                ...placeFrame(
                    frame,
                    image,
                    [0, 0],
                    defeatedImage ? defeatedOverride : null,
                    defeatedImage ? defeatedOverrideFrame : null,
                ),
            };
            currentArt.receipt.override.groupId = defeatedImage ? defeatedOverride.groupId : null;
            currentArt.receipt.override.selection = defeatedImage
                ? placementRules.status.custom
                : placementRules.status.stock;
            describeArt(
                currentArt,
                defeatedImage ? defeatedOverride : null,
                defeatedImage ? defeatedOverrideFrame : null,
            );
            const { left, top, width, height } = currentArt;
            ctx.drawImage(image, left, top, width, height);
            notifyPaint();
            return;
        }
        const reduced = reducedMotionRequested();
        const reacting = flashAt !== null && !reduced;
        const clipping = !motion && !bodyReaction && reacting && hurt && hurtPlacement;
        const resolved = ResolveActiveStageSource({
            pose, viewImages, viewOverrides, sourceFrames,
            heldOverride: restOverride(),
            restPosePath: sourceFrames[restPose(activeOwner())]?.path,
            playing, bodyReaction, heldBookend, sampledIndex, clipping, hurt, hurtPlacement,
            frameForPath,
        });
        const { frame, custom, activeOverride, overrideFrame, hurtFrame, frameIndex } = resolved;
        const source = motion?.image ?? resolved.source;
        if (!source)
        {
            return;
        }
        const reactionProgress = flashElapsed / flashMs;
        const track = flashAt !== null ? SampleBodyTrack(flashReaction,reactionProgress) : null;
        const recoilX = track ? track.dx : 0;
        const bodyX = x + recoilX;
        const stageCenter = leftPadding + placementRules.stageRoot[0];
        const stageFloor = topPadding + placementRules.stageFloor;
        const normalized = motion
            ? ArmourPlacement(motion, source, bodyHeight, stageCenter, stageFloor, rig)
            : placeFrame(
                hurtFrame || frame, source, [bodyX, 0],
                clipping ? null : activeOverride, clipping ? null : overrideFrame,
            );
        // The reaction's blocks carry their own gates, so a squash that Reduced motion blocks is already absent.
        const resized = track ? ResizeBox(normalized, track) : normalized;
        const drawn = track ? { ...resized, top: resized.top + track.dy } : resized;
        const { left, top, width, height } = drawn;
        const dimensions = frame.size
            || [placementRules.logicalSize[0], placementRules.logicalSize[0]];
        currentArt = { canvas, image: source, ...normalized, left, top, width, height };
        if (!motion)
        {
            describeArt(currentArt, activeOverride, overrideFrame, frameIndex, x, recoilX);
            currentArt.receipt.override.groupId = activeOverride?.groupId || null;
            currentArt.receipt.override.selection = custom
                ? placementRules.status.custom
                : placementRules.status.stock;
            currentArt.receipt.override.requestedGroup = playing?.action
                ? triggerGroup(playing.action)?.groupId || null
                : null;
        }
        ctx.save();
        // Loaded outfit and hurt images never change their pixels after decoding.
        auraRenderer.draw(
            ctx,
            source,
            filterFor(pose, playing?.sequence.action || playing?.action),
            left,
            top,
            width,
            height,
            {
                materialize: materialize && !FxOff('glow'),
                still: FxOff('glow'),
                base: auraBase(normalized),
                immutable: true,
                reuse: !!classSmash && playing?.action === 'smash' && !clipping && !reacting,
            },
        );
        ctx.restore();
        // Trails share body registration, but never enter its aura or hit mask.
        if (
            !motion && effect && !still && !FxOff('sparks') && !reducedMotionRequested()
            && !document.body.classList.contains('reduce-flashes')
        )
        {
            const overlay = viewImages.get(effect);
            if (overlay)
            {
                ctx.drawImage(
                    overlay,
                    128 + leftPadding + x,
                    16 + topPadding,
                    placementRules.logicalSize[0],
                    placementRules.logicalSize[0],
                );
                if (el.dataset.effect !== effect)
                {
                    el.dataset.effect = effect;
                }
            }
        }
        // Reduce flashes suppresses the tint (SPEC §7.4); its colour follows hitFlash.style; the knock-back stays.
        const tintOff=!track||track.tint===null;
        // The tint holds steady until the flash block's `to` share; no strobe gaps.
        const flash = tintOff || reduced ? 0 : 1;
        if (flash)
        {
            if (mask.width !== dimensions[0])
            {
                mask.width = dimensions[0];
            }
            if (mask.height !== dimensions[1])
            {
                mask.height = dimensions[1];
            }
            maskCtx.clearRect(0, 0, mask.width, mask.height);
            maskCtx.globalCompositeOperation = 'source-over';
            maskCtx.drawImage(source, 0, 0, mask.width, mask.height);
            maskCtx.globalCompositeOperation = 'source-in';
            maskCtx.fillStyle=track.tint;
            maskCtx.fillRect(0, 0, mask.width, mask.height);
            ctx.save();
            ctx.globalAlpha=flash>0?track.opacity:0;
            ctx.drawImage(mask, left, top, width, height);
            ctx.restore();
        }
        notifyPaint();
    }
    function clearAction()
    {
        releaseOwner(playing?.owner);
        playing = null;
        resources = [];
    }
    function clearBodyReaction()
    {
        releaseOwner(bodyReaction?.owner);
        bodyReaction = null;
    }
    function cancelReservations()
    {
        for (const owner of [...reservations])
        {
            if (owner.reserved)
            {
                releaseOwner(owner);
            }
        }
    }
    function clearHit()
    {
        releaseOwner(hitOwner);
        hitOwner = null;
        flashAt = null;
        flashReaction = null;
        flashElapsed = 0;
    }
    function tick(now)
    {
        request = null;
        if (disposed)
        {
            return;
        }
        finishingOwner = activeOwner() ? { ...activeOwner(), rest, stance } : null;
        const completed = [];
        if (playing)
        {
            elapsed = Math.min(
                playing.duration,
                elapsed + Math.max(0, now - Math.max(last, holdUntil)),
            );
            if (playing.awaitContact && !reducedMotionRequested())
            {
                elapsed = Math.min(elapsed, playing.contactMs);
            }
            if (elapsed >= playing.duration || reducedMotionRequested())
            {
                completed.push(playing.owner);
                playing = null;
                resources = [];
                pose = restPose(finishingOwner);
            }
        }
        if (flashAt !== null)
        {
            flashElapsed += Math.max(0, now - Math.max(last, holdUntil));
            if (flashElapsed >= flashMs)
            {
                completed.push(hitOwner);
                hitOwner = null;
                flashAt = null;
                flashReaction = null;
            }
        }
        if (bodyReaction)
        {
            bodyReaction.elapsed += Math.max(0, now - Math.max(bodyReaction.last, holdUntil));
            bodyReaction.last = Math.max(bodyReaction.last, now);
            if (bodyReaction.elapsed >= bodyReaction.duration)
            {
                completed.push(bodyReaction.owner);
                bodyReaction = null;
                if (!playing)
                {
                    pose = restPose(finishingOwner);
                }
            }
        }
        last = Math.max(last, now);
        // A held pose can span many refreshes. Keep action clocks responsive
        // without resolving the rig and aura settings for identical idle pixels.
        if (playing || flashAt !== null || bodyReaction || !playback || now >= playback.nextFrame())
        {
            paint(now);
        }
        completed.forEach(releaseOwner);
        finishingOwner = null;
        commitSources();
        if (playing || flashAt !== null || bodyReaction || (playback?.moving() && el.isConnected))
        {
            request = requestAnimationFrame(tick);
        }
    }
    const wake = () =>
    {
        if (request === null && !disposed)
        {
            last = performance.now();
            request = requestAnimationFrame(tick);
        }
    };
    function settle()
    {
        clearAction();
        if (!bodyReaction && flashAt === null)
        {
            holdUntil = 0;
        }
        elapsed = 0;
        pose = restPose();
        paint();
        commitSources();
        if (playback?.moving()) wake();
    }
    function endReaction()
    {
        if (flashAt === null && !bodyReaction)
        {
            return false;
        }
        clearBodyReaction();
        clearHit();
        holdUntil = 0;
        if (!playing)
        {
            pose = restPose();
        }
        paint();
        commitSources();
        return true;
    }
    function settleStage({ reaction = false } = {})
    {
        cancelReservations();
        if (reaction)
        {
            clearBodyReaction();
            clearHit();
            holdUntil = 0;
        }
        settle();
    }
    // Instant drops pacing and hit-stop but keeps fixed-duration effects, so the hurt clip still plays.
    function hit(ms = 220, action = 'hit', reaction = null)
    {
        if (still || motionOff('hit'))
        {
            return false;
        }
        const sequence = !reducedMotionRequested()
            ? (preparedActions.has(action)
                ? preparedActions.get(action)
                : overrideSequence('hit', ms) || overrideSequence('hurt', ms))
            : null;
        preparedActions.delete(action);
        const now = performance.now();
        if (sequence)
        {
            const duration = sequence.durations.reduce((sum, duration) => sum + duration, 0);
            clearBodyReaction();
            bodyReaction = {
                kind: 'hit',
                sequence,
                elapsed: 0,
                last: now,
                duration,
                owner: acquireOwner(sourceStageConfig.owners.reaction, sequence),
            };
        }
        clearHit();
        hitOwner = acquireOwner(sourceStageConfig.owners.hit);
        flashAt = now;
        flashMs = Math.max(HURT_CLIP_MIN_MS, ms > 0 ? ms : 220);
        flashReaction=reaction||GatedHit();
        flashElapsed = 0;
        if (sequence)
        {
            paint();
        }
        wake();
        return true;
    }
    const ready = preload();
    void ready.then(complete =>
    {
        if (complete)
        {
            installSourceController();
        }
    });
    // Registered before the return below, so dispose can always remove it.
    const onVisualRefresh = async event =>
    {
        if (disposed)
        {
            return;
        }
        playback = createPlayback();
        if (playback)
        {
            await playback.preload({ progressive: true });
            if (!disposed)
            {
                paint(performance.now(), true);
                if (playback?.moving()) wake();
            }
            return;
        }
        visualRefreshPending = true;
        if (event?.type === SPRITE_VISUAL_REFRESH_EVENT)
        {
            rigRefreshPending = true;
            commitSources();
            void preloadOverrides().then(() =>
            {
                rigRefreshPending = true;
                commitSources();
            });
        }
        if (sourceController)
        {
            void refreshSources();
            return;
        }
        void preloadOverrides().then(() =>
        {
            if (!disposed)
            {
                commitSources();
            }
        });
    };
    globalThis.window?.addEventListener?.(SPRITE_VISUAL_REFRESH_EVENT, onVisualRefresh);
    globalThis.document?.addEventListener?.(ART_SOURCE_EVENT, onVisualRefresh);
    function startAction(key, sequence, ms, aura, owner)
    {
        if (disposed || rest === placementRules.defeatedTrigger || !sequence)
        {
            releaseOwner(owner);
            commitSources();
            return false;
        }
        clearBodyReaction();
        if (still || reducedMotionRequested() || ms <= placementRules.preview.zero)
        {
            releaseOwner(owner);
            settle();
            return true;
        }
        clearAction();
        if (sequence.overrideGroup)
        {
            ms = sequence.durations.reduce(
                (sum, duration) => sum + duration,
                placementRules.preview.zero,
            );
        }
        resources = aura || [];
        elapsed = placementRules.preview.zero;
        holdUntil = placementRules.preview.zero;
        playing = { action: key, sequence, duration: ms, owner };
        try
        {
            paint(performance.now(), true);
            last = performance.now();
            wake();
            return true;
        }
        catch (error)
        {
            if (playing?.owner === owner)
            {
                clearAction();
                holdUntil = placementRules.preview.zero;
                elapsed = placementRules.preview.zero;
                pose = restPose();
            }
            releaseOwner(owner);
            throw error;
        }
    }
    function reserveAction(action, speed = ANIM_SPEEDS.normal)
    {
        return ReserveAlternativeStageAction({
            action, speed, disposed, still, reducedMotion: reducedMotionRequested(), rest, stance,
            pilotFrames, family, overrideSequence, acquireOwner, releaseOwner, startAction,
            commitSources,
        });
    }
    return Object.freeze({
        el,
        ready,
        reserveAction,
        ownsMotion: true,
        animationSetId: 'class-cards-' + classId,
        poses: [
            ...Object.keys(family.frames),
            ...Object.keys(family.sequences),
            'idle',
            'guard',
            'hit',
            'defeated',
            'cast',
            'power',
        ],
        // True while an action, reaction or hit-stop hold is running: the body may be paused yet about to move again.
        get busy()
        {
            return !!playing || flashAt !== null || !!bodyReaction || holdUntil > performance.now();
        },
        get sourceReady()
        {
            return sourcePreparation;
        },
        get sourceStatus()
        {
            return sourceController?.state || null;
        },
        get pose()
        {
            return pose;
        },
        get currentArt()
        {
            return currentArt;
        },
        get hudHead()
        {
            return Number.isFinite(hudHeadY)
                ? { canvas, y: hudHeadY, coverage: hudHeadCoverage }
                : null;
        },
        get hudKeepout()
        {
            return hudKeepout ? { canvas, ...hudKeepout } : null;
        },
        // The neutral ready frame's placement, whatever pose is showing: the pose-independent box the battlefield
        // anchors the player's HUD to (owner 2026-11-05: layout is fixed once combat starts, poses never move it).
        get restArt()
        {
            const base = playback?.readyPose();
            if (base)
            {
                const rig = activeView() ? activeView().rig : GetActorSpriteRig(classId);
                const box = ArmourPlacement(
                    base, base.image, bodyHeight,
                    leftPadding + placementRules.stageRoot[0],
                    topPadding + placementRules.stageFloor, rig,
                );
                return { canvas, image: base.image, ...box };
            }
            const group = triggerGroup('ready');
            const overrideFrame = group?.frames[0];
            const custom = (activeView()?.overrideImages || overrideImages).get(
                overrideFrame?.file,
            );
            const image = custom || images.get('ready');
            const frame = custom ? frameForPath(overrideFrame.file) : frames.ready;
            return image && frame
                ? {
                    canvas,
                    image,
                    ...placeFrame(
                        frame,
                        image,
                        [0, 0],
                        custom ? group : null,
                        custom ? overrideFrame : null,
                    ),
                }
                : null;
        },
        get rest()
        {
            return rest;
        },
        get stance()
        {
            return stance;
        },
        // Capability belongs to the selected profile, not transient bitmap readiness.
        // The receipt callback is chosen before its paced reaction runs, so an image
        // that finishes loading during the wind-up must still be eligible to play.
        reactionForHit(event, fallback)
        {
            return playback ? ArmourReactionFor(event, fallback) : fallback;
        },
        get reactionPoses()
        {
            const poses = ['evade', 'guard-break', 'fully-defended', 'defend'].filter(kind =>
                triggerGroup(kind)
                || (pilotFrames && selectedWeaponSequence(kind).poses.every(pose => frames[pose]))
            );
            if (!pilotFrames && playback && !poses.includes(ArmourClipRules.guard.reaction))
            {
                poses.push(ArmourClipRules.guard.reaction);
            }
            return poses;
        },
        reactionTiming(kind, speed = ANIM_SPEEDS.normal)
        {
            const sequence = overrideSequence(kind, speed?.reactionMs, speed?.minFrameMs);
            preparedReactions.set(kind, sequence);
            return sequence
                ? OverrideSequenceTiming(sequence)
                : selectedWeaponSequenceTiming(selectedWeaponSequence(kind), speed);
        },
        reactPose(kind, ms = placementRules.defaultReactionMs)
        {
            const plan = ResolveReactPosePlan({
                kind, ms, disposed, rest, still, reducedMotion: reducedMotionRequested(),
                playback, preparedReactions, overrideSequence, pilotFrames, images,
            });
            if (!plan)
            {
                return false;
            }
            clearBodyReaction();
            bodyReaction = {
                kind,
                sequence: plan.sequence,
                elapsed: 0,
                last: performance.now(),
                duration: plan.duration,
                owner: acquireOwner(sourceStageConfig.owners.reaction, plan.sequence),
            };
            paint();
            bodyReaction.last = performance.now();
            wake();
            return true;
        },
        get presentation()
        {
            return {
                rest,
                pose,
                stance,
                action: playing?.action,
                elapsed,
                duration: playing?.duration,
                resources,
                savedAt: Date.now(),
            };
        },
        setStance(next)
        {
            if (disposed)
            {
                return false;
            }
            const normalized = Object.hasOwn(heldFrames, next) ? next : null;
            // Re-selecting an already held stance cannot change its pixels. Loading
            // artwork has its own paint callback; action/reaction clocks stay owned.
            if (
                normalized === stance && el.dataset.stance !== undefined
                && (playing || pose === restPose())
            )
            {
                return !!stance;
            }
            stance = normalized;
            el.dataset.stance = stance || 'neutral';
            if (!playing)
            {
                pose = restPose();
                paint();
                if (playback?.moving()) wake();
            }
            return !!stance;
        },
        setPose(next)
        {
            if (family.frames[next])
            {
                clearAction();
                pose = next;
                paint();
                commitSources();
                return true;
            }
            return false;
        },
        seek(action, time, duration = placementRules.defaultActionMs)
        {
            const sequence = family.sequences[action];
            if (!sequence || disposed)
            {
                return false;
            }
            if (request !== null)
            {
                cancelAnimationFrame(request);
            }
            request = null;
            clearAction();
            playing = {
                action,
                sequence,
                duration,
                owner: acquireOwner(sourceStageConfig.owners.action, sequence),
            };
            elapsed = time;
            paint();
            // A paused scrub has no next RAF to pick up a cold frame.
            const sought = playing;
            playback?.pendingFrame()?.then(() =>
            {
                if (!disposed && playing === sought) paint();
            }, () => {});
            return true;
        },
        setRestPose(next = 'idle', { resume, immediate = false } = {})
        {
            if (next === rest && playing && !resume)
            {
                return;
            }
            // A settled canvas already owns these exact rest pixels. A HUD receipt
            // must not rasterize it again; initial/failed loads have no currentArt,
            // and action, reaction and asset-load paths still paint themselves.
            if (
                next === rest && !resume && !playing && flashAt === null && !bodyReaction
                && currentArt && paintedLite === liteRendering() + '/' + FxOff('glow')
                && el.dataset.rest === next && pose === restPose()
            )
            {
                resources = [];
                elapsed = 0;
                return;
            }
            rest = next;
            el.dataset.rest = next;
            if (next === 'defeated')
            {
                cancelReservations();
                clearBodyReaction();
                clearHit();
            }
            if (
                resume?.action && resume.rest === next && !immediate && !still
                && !reducedMotionRequested()
            )
            {
                const sequence = family.sequences[resume.action];
                // A saved action remains wall-clock based: render work may legitimately
                // expire an already stale presentation, and never extends its lifetime.
                elapsed = resume.elapsed + Math.max(0, Date.now() - resume.savedAt);
                if (sequence && elapsed < resume.duration)
                {
                    clearAction();
                    playing = {
                        action: resume.action,
                        sequence,
                        duration: resume.duration,
                        owner: acquireOwner(sourceStageConfig.owners.action, sequence),
                    };
                    resources = resume.resources || [];
                    paint(performance.now(), true);
                    elapsed = resume.elapsed + Math.max(0, Date.now() - resume.savedAt);
                    if (elapsed < resume.duration)
                    {
                        last = performance.now();
                        wake();
                        return;
                    }
                }
            }
            settle();
        },
        actionTiming(action, speed = ANIM_SPEEDS.normal)
        {
            const key = CARD_ANIMATION_ALIASES[action] || action;
            const override = overrideSequence(key, speed?.lungeMs, speed?.minFrameMs);
            const sequence = override || family.sequences[key];
            if (!reservations.size)
            {
                preparedActions.set(key, sequence);
            }
            if (!sequence)
            {
                return null;
            }
            return override ? OverrideSequenceTiming(override) : cardSequenceTiming(sequence, speed);
        },
        play(action, ms, aura = [], options = {})
        {
            if (disposed || (rest === 'defeated' && action !== 'defeated'))
            {
                return false;
            }
            if (action === 'hit' || action === 'hurt')
            {
                return hit(ms, action, options?.reaction);
            }
            ms ??= placementRules.defaultActionMs;
            if (action === 'defeated')
            {
                rest = 'defeated';
                cancelReservations();
                clearBodyReaction();
                clearHit();
                settle();
                return true;
            }
            const key = CARD_ANIMATION_ALIASES[action] || action;
            let sequence = preparedActions.has(key)
                ? preparedActions.get(key)
                : overrideSequence(key, ms) || family.sequences[key];
            preparedActions.delete(key);
            if (!sequence)
            {
                return false;
            }
            if (
                pilotFrames && !sequence.overrideGroup && key === 'counterPrepare'
                && stance === 'evade'
            )
            {
                sequence = { ...sequence, poses: ['pilot-evade'] };
            }
            const owner = acquireOwner(sourceStageConfig.owners.action, sequence);
            return startAction(key, sequence, ms, aura, owner);
        },
        contactCue()
        {
            return CreateAlternativeContactCue({
                action: playing,
                still,
                reducedMotion: reducedMotionRequested(),
                isActive: action => !disposed && rest !== 'defeated' && playing === action,
                advanceToContact: contactMs =>
                {
                    elapsed = Math.max(elapsed, contactMs);
                    paint(performance.now(), true);
                    last = performance.now();
                    wake();
                },
                remainingMs: action =>
                    (disposed || playing !== action)
                        ? 0
                        : Math.max(0, action.duration - elapsed)
                            + Math.max(0, holdUntil - performance.now()),
            });
        },
        hold(ms)
        {
            if (!(playing || flashAt !== null || bodyReaction) || !(ms > 0))
            {
                return false;
            }
            // Contact is cued by the timeline timer; a delayed RAF may still show
            // the preceding wind-up. Paint the reviewed contact before hit-stop.
            const contact = !bodyReaction ? ContactTimestampMs(playing) : null;
            if (contact !== null && elapsed < contact)
            {
                elapsed = contact;
                paint();
            }
            holdUntil = Math.max(performance.now(), holdUntil) + ms;
            return true;
        },
        react(resource)
        {
            clearTimeout(reactionTimer);
            el.dataset.poseReaction = resource;
            reactionTimer = setTimeout(() =>
            {
                el.dataset.poseReaction = '';
            }, 180);
        },
        settle: settleStage,
        endReaction,
        dispose()
        {
            if (globalThis.CustomEvent)
            {
                el.dispatchEvent(new CustomEvent(placementRules.stageDisposeEvent));
            }
            disposed = true;
            globalThis.window?.removeEventListener?.(SPRITE_VISUAL_REFRESH_EVENT, onVisualRefresh);
            globalThis.document?.removeEventListener?.(ART_SOURCE_EVENT, onVisualRefresh);
            clearTimeout(reactionTimer);
            if (request !== null)
            {
                cancelAnimationFrame(request);
            }
            request = null;
            clearAction();
            clearBodyReaction();
            clearHit();
            for (const owner of [...reservations])
            {
                releaseOwner(owner);
            }
            sourceController?.dispose();
            images.clear();
            down = null;
            hurt = null;
            auraRenderer.dispose();
        },
    });
}
