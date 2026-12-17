// Unity-style interactive <canvas> Combat Rig Stage V2 & Shared-Baseline Lineup Audit:
// - 2-Handle Unity Gizmo: yellow Floor Pivot Pin (drag anchorX/anchorY) + green Corner Scale Handle
//   (drag group poseScale with feet locked to the floor baseline).
// - Translucent Standing Idle Ghost + Head-Size Caliper Circle (green when head proportion matches
//   Idle, amber when drifting so squatting sprites never balloon!).
// - Optional active Backdrop Studio scene preview, Reference Opponent silhouette & Contact Strike Guide.
// - A/B Stock Compare overlay badge & offscreen Alpha-Bounds auto-grounding scanner.
// - BuildSpriteLineupView: side-by-side pose lineup on one shared floor line with height ruler ticks.
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    BodyLandmarks,
    FramePlacement,
    LayeredScenes,
} from './spriteGameContent.js';
import { AnalyzeFrameAnomalies, MeasureImageAlphaBounds } from './spriteRigAnalysis.js';
import config from './spriteStudioConfig.json' with { type: 'json' };
import textKeys from './spriteStudioTextKeys.json' with { type: 'json' };
import { SpriteFrameQuery } from './spriteSourceSelection.js';

const {
    classes,
    stage: cfg,
    analysis,
    limits,
    defaults,
    separators,
    strings,
} = config;
const { stage: stKeys, anomalies: anKeys } = textKeys;

const ZERO = defaults.anchorX;
const ONE = defaults.combatScale;
const imageCache = new Map();
const boundsCache = new Map();

function textOf(subKey, tokens)
{
    return StudioText([config.textPrefix, subKey].join(separators.dot), tokens);
}

function loadImage(src, onReady)
{
    if (!src)
    {
        return null;
    }
    const cached = imageCache.get(src);
    if (cached)
    {
        if (!cached.loaded && !cached.failed && onReady)
        {
            cached.callbacks.add(onReady);
        }
        return cached;
    }
    const entry = {
        img: new globalThis.Image(),
        loaded: false,
        failed: false,
        callbacks: new Set(onReady ? [onReady] : []),
    };
    entry.img.addEventListener(DomEvent.Load, () =>
    {
        entry.loaded = true;
        boundsCache.set(src, MeasureImageAlphaBounds(entry.img));
        entry.callbacks.forEach(callback => callback());
        entry.callbacks.clear();
    });
    entry.img.addEventListener(DomEvent.Error, () =>
    {
        entry.failed = true;
        entry.callbacks.forEach(callback => callback());
        entry.callbacks.clear();
    });
    entry.img.src = src;
    imageCache.set(src, entry);
    return entry;
}

/** Returns cached alpha bounds for `src` (if loaded), or null. */
export function CachedSpriteBounds(src)
{
    return src ? (boundsCache.get(src) ?? null) : null;
}

function drawGridAndFloor(ctx, layers)
{
    const grad = ctx.createLinearGradient(ZERO, ZERO, ZERO, cfg.height);
    grad.addColorStop(ZERO, cfg.bgTop);
    grad.addColorStop(ONE, cfg.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(ZERO, ZERO, cfg.width, cfg.height);
    if (!layers.floor)
    {
        return;
    }
    ctx.save();
    ctx.strokeStyle = cfg.gridColor;
    ctx.lineWidth = cfg.lineWidth;
    for (let x = cfg.gridSpacing; x < cfg.width; x += cfg.gridSpacing)
    {
        ctx.beginPath();
        ctx.moveTo(x, ZERO);
        ctx.lineTo(x, cfg.height);
        ctx.stroke();
    }
    for (let y = cfg.gridSpacing; y < cfg.height; y += cfg.gridSpacing)
    {
        ctx.beginPath();
        ctx.moveTo(ZERO, y);
        ctx.lineTo(cfg.width, y);
        ctx.stroke();
    }
    ctx.strokeStyle = cfg.floorColor;
    ctx.beginPath();
    ctx.moveTo(cfg.padding, cfg.floorY);
    ctx.lineTo(cfg.width - cfg.padding, cfg.floorY);
    ctx.stroke();
    ctx.restore();
}

function drawBackdropPreview(ctx, onReady)
{
    const firstScene = Object.values(LayeredScenes())[ZERO];
    const backdropLayer = firstScene?.layers?.find((layer) => Boolean(layer?.asset));
    if (!backdropLayer?.asset)
    {
        return;
    }
    const entry = loadImage(backdropLayer.asset, onReady);
    if (!entry?.loaded || !entry.img.naturalWidth)
    {
        return;
    }
    ctx.save();
    ctx.globalAlpha = cfg.backdropAlpha;
    ctx.drawImage(entry.img, ZERO, ZERO, cfg.width, cfg.height);
    ctx.restore();
}

function drawSpriteLayer(ctx, entry, cx, floorY, scale, alpha)
{
    if (!entry?.loaded || !entry.img.naturalWidth)
    {
        return null;
    }
    const drawH = cfg.baseHeight * scale;
    const ratio = entry.img.naturalWidth / entry.img.naturalHeight;
    const drawW = drawH * ratio;
    const x = cx - drawW / cfg.half;
    const y = floorY - drawH;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(entry.img, x, y, drawW, drawH);
    ctx.restore();
    return {
        x,
        y,
        w: drawW,
        h: drawH,
    };
}

function projectPlacement(model, zoom)
{
    const cameraScale = cfg.baseHeight / model.reference.height * (zoom || defaults.zoom);
    const density = cameraScale * model.outerScale;
    const [floorX, floorY] = model.reference.floor;
    const x = value => cfg.width / cfg.half + (value - floorX) * density;
    const y = value => cfg.floorY + (value - floorY) * density;
    return {
        camera: { scale: cameraScale, density, floor: model.reference.floor },
        screen: {
            x: x(model.left),
            y: y(model.top),
            w: model.width * density,
            h: model.height * density,
            root: model.receipt.root.map((value, axis) => axis === ZERO ? x(value) : y(value)),
            pivot: [x(floorX + (model.rig?.anchorX || ZERO)),
                y(floorY + (model.rig?.anchorY || ZERO))],
            headY: model.head ? y(model.head.y) : null,
            envelope: {
                x: x(model.envelope.left),
                y: y(model.envelope.top),
                w: (model.envelope.right - model.envelope.left) * density,
                h: (model.envelope.bottom - model.envelope.top) * density,
            },
        },
    };
}

function placedRaster(query, onReady)
{
    let model = FramePlacement(query);
    if (!model)
    {
        return null;
    }
    let entry = model.preparedDefault
        ? {
            img: model.image,
            loaded: Boolean(model.image?.naturalWidth && model.image?.naturalHeight),
            failed: false,
        }
        : loadImage(model.requestedPath, onReady);
    if (entry?.failed && model.requestedPath !== model.fallbackPath)
    {
        entry = loadImage(model.fallbackPath, onReady);
    }
    if (entry?.loaded && !model.preparedDefault)
    {
        model = FramePlacement({
            ...query,
            nativeSize: [entry.img.naturalWidth, entry.img.naturalHeight],
        });
    }
    return { model, entry };
}

/** Prepares explicit files while default previews borrow their existing complete bank resources. */
export function PrepareSpriteStudioSelection(selection, onReady)
{
    return (selection.group?.frames || []).map((frame, frameIndex) =>
    {
        const query = SpriteFrameQuery(
            { ...selection, file: undefined, frame: undefined },
            frame,
            frameIndex,
        );
        const selected = placedRaster(query, onReady);
        return selected
            ? Boolean(selected.entry?.loaded)
            : Boolean(loadImage(frame.file, onReady)?.loaded);
    }).every(Boolean);
}

/** Removes one disposed view's callbacks from every still-pending ordinary image. */
export function ReleaseSpriteImageCallback(callback)
{
    for (const entry of imageCache.values())
    {
        entry.callbacks.delete(callback);
    }
}

function drawPlacedLayer(ctx, current, selection, alpha, onReady)
{
    const changesFrame = selection.frame || selection.frameIndex !== undefined;
    const merged = {
        ...current,
        file: changesFrame ? undefined : current.file,
        ...selection,
    };
    const query = SpriteFrameQuery(
        {
            ...merged,
            targetDurationMs: merged.targetDurationMs
                ?? (merged.group?.frames?.length || ZERO) * limits.defaultFrameMs,
        },
        merged.frame,
        merged.frameIndex,
    );
    const selected = placedRaster(query, onReady);
    if (!selected)
    {
        return null;
    }
    const { model, entry } = selected;
    const projected = projectPlacement(model, current.zoom);
    if (entry?.loaded && entry.img.naturalWidth && alpha > ZERO)
    {
        const rect = projected.screen;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(entry.img, rect.x, rect.y, rect.w, rect.h);
        ctx.restore();
    }
    return { model, ...projected, loaded: Boolean(entry?.loaded), rasterPath: entry?.img?.src };
}

function drawHeadCaliper(ctx, idleRect, bodyRect, headRatio)
{
    const refRect = idleRect || bodyRect;
    if (!refRect)
    {
        return;
    }
    const radius = Math.max(cfg.crosshairSize, refRect.h * analysis.headBandRadiusFrac);
    const matched = Math.abs(headRatio - ONE) <= analysis.caliperMatchTolerance;
    ctx.save();
    ctx.strokeStyle = matched
        ? cfg.caliperMatchColor
        : cfg.caliperDriftColor;
    ctx.lineWidth = cfg.gizmoLineWidth;
    ctx.setLineDash(cfg.dash);
    const targetRect = bodyRect || refRect;
    const cx = targetRect.x + targetRect.w / cfg.half;
    const cy = targetRect.y + targetRect.h * analysis.headBandTopFrac + radius;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, ZERO, Math.PI * cfg.twoPi);
    ctx.stroke();
    ctx.restore();
}

function drawStrikeGuide(ctx, isContact)
{
    const x = Math.round(cfg.width * cfg.strikeLineXRatio);
    ctx.save();
    ctx.strokeStyle = cfg.strikeLineColor;
    ctx.lineWidth = isContact
        ? cfg.gizmoLineWidth
        : cfg.lineWidth;
    ctx.setLineDash(cfg.dash);
    ctx.beginPath();
    ctx.moveTo(x, cfg.padding);
    ctx.lineTo(x, cfg.floorY);
    ctx.stroke();
    ctx.restore();
}

function drawLandmarkBox(ctx, rect, file)
{
    const lm = file
        ? BodyLandmarks()[file]
        : null;
    if (!rect || !lm || !lm.height)
    {
        return;
    }
    const headY = rect.y + (lm.headY / lm.height) * rect.h;
    const feetY = rect.y + (lm.feetY / lm.height) * rect.h;
    ctx.save();
    ctx.strokeStyle = cfg.landmarkColor;
    ctx.setLineDash(cfg.dash);
    ctx.lineWidth = cfg.lineWidth;
    ctx.strokeRect(rect.x, headY, rect.w, Math.max(ONE, feetY - headY));
    ctx.restore();
}

function drawCrosshair(ctx, x, y, dragging)
{
    const r = cfg.crosshairSize;
    ctx.save();
    ctx.strokeStyle = dragging
        ? cfg.crosshairActive
        : cfg.crosshairColor;
    ctx.lineWidth = cfg.gizmoLineWidth;
    ctx.beginPath();
    ctx.arc(x, y, r, ZERO, Math.PI * cfg.twoPi);
    ctx.moveTo(x - r - cfg.half, y);
    ctx.lineTo(x + r + cfg.half, y);
    ctx.moveTo(x, y - r - cfg.half);
    ctx.lineTo(x, y + r + cfg.half);
    ctx.stroke();
    ctx.restore();
}

function drawScaleHandle(ctx, x, y, dragging)
{
    const s = cfg.scaleHandleSize;
    ctx.save();
    ctx.fillStyle = dragging
        ? cfg.crosshairActive
        : cfg.scaleHandleColor;
    ctx.strokeStyle = cfg.bgTop;
    ctx.lineWidth = cfg.lineWidth;
    ctx.fillRect(x - s / cfg.half, y - s / cfg.half, s, s);
    ctx.strokeRect(x - s / cfg.half, y - s / cfg.half, s, s);
    ctx.restore();
}

function drawStockBadge(ctx)
{
    ctx.save();
    ctx.fillStyle = cfg.stockBadgeBg;
    ctx.fillRect(cfg.stockBadgeX, cfg.stockBadgeY, cfg.stockBadgeW, cfg.stockBadgeH);
    ctx.fillStyle = cfg.stockBadgeColor;
    ctx.font = cfg.font;
    ctx.textAlign = cfg.alignCenter;
    ctx.textBaseline = cfg.baselineMiddle;
    ctx.fillText(
        strings.stockTag,
        cfg.stockBadgeX + cfg.stockBadgeW / cfg.half,
        cfg.stockBadgeY + cfg.stockBadgeH / cfg.half,
    );
    ctx.restore();
}

/** Creates the interactive Sprite Studio V2 <canvas> stage with 2-handle anchor + scale gizmo. */
export function CreateSpriteStudioCanvas({
    onAnchorDrag,
    onAnchorPreview,
    onScaleDrag,
    onScalePreview,
    onAnalysis,
    missingLabel,
    pendingLabel,
    onDragStart,
    onDragCancel,
})
{
    const canvas = El(DomTag.Canvas, classes.stageCanvas);
    canvas.width = cfg.width;
    canvas.height = cfg.height;
    const ctx = canvas.getContext(cfg.twoD);
    let current = null;
    let dragState = null;
    let lastPlacement = null;
    let disposed = false;
    let lastScaleHandle = {
        x: cfg.width / cfg.half + cfg.shadowRx,
        y: cfg.floorY - cfg.baseHeight,
    };

    function paintPlaced()
    {
        if (!FramePlacement(SpriteFrameQuery(current, current.frame, current.frameIndex)))
        {
            lastPlacement = null;
            return false;
        }
        const { layers, frame, prevFrame, compareStock } = current;
        drawGridAndFloor(ctx, layers);
        if (layers.backdrop)
        {
            drawBackdropPreview(ctx, paint);
        }
        if (layers.opponent && current.opponentFile)
        {
            drawSpriteLayer(
                ctx,
                loadImage(current.opponentFile, paint),
                Math.round(cfg.width * cfg.opponentXRatio),
                cfg.floorY,
                ONE,
                cfg.opponentAlpha,
            );
        }
        lastPlacement = drawPlacedLayer(ctx, current, {}, ZERO, paint);
        const { model, screen, camera } = lastPlacement;
        const [pivotX, pivotY] = screen.pivot;
        if (layers.shadow)
        {
            ctx.save();
            ctx.fillStyle = cfg.shadowColor;
            ctx.beginPath();
            ctx.ellipse(
                pivotX,
                pivotY,
                cfg.shadowRx * model.outerScale,
                cfg.shadowRy,
                ZERO,
                ZERO,
                Math.PI * cfg.twoPi,
            );
            ctx.fill();
            ctx.restore();
        }
        if (layers.silhouette)
        {
            drawPlacedLayer(ctx, current, { reference: true }, cfg.silhouetteAlpha, paint);
        }
        if (layers.onion && prevFrame?.file)
        {
            drawPlacedLayer(
                ctx,
                current,
                {
                    frame: prevFrame,
                    frameIndex: Math.max(ZERO, current.frameIndex - ONE),
                },
                cfg.onionAlpha,
                paint,
            );
        }
        if (layers.body)
        {
            lastPlacement = drawPlacedLayer(ctx, current, {}, ONE, paint);
            if (!lastPlacement.loaded)
            {
                ctx.save();
                ctx.fillStyle = cfg.placeholderColor;
                ctx.font = cfg.font;
                ctx.textAlign = cfg.alignCenter;
                ctx.textBaseline = cfg.baselineMiddle;
                ctx.fillText(
                    pendingLabel || missingLabel || strings.empty,
                    cfg.width / cfg.half,
                    cfg.height / cfg.half,
                );
                ctx.restore();
            }
        }
        if (layers.landmarks)
        {
            const rect = screen.envelope;
            ctx.save();
            ctx.strokeStyle = cfg.landmarkColor;
            ctx.setLineDash(cfg.dash);
            ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
            ctx.restore();
        }
        if (layers.caliper && screen.headY !== null)
        {
            ctx.save();
            ctx.strokeStyle = cfg.landmarkColor;
            ctx.beginPath();
            ctx.moveTo(screen.envelope.x, screen.headY);
            ctx.lineTo(screen.envelope.x + screen.envelope.w, screen.headY);
            ctx.stroke();
            ctx.restore();
        }
        if (layers.strike)
        {
            drawStrikeGuide(ctx, Boolean(frame?.isContact));
        }
        if (frame?.isContact)
        {
            ctx.save();
            ctx.strokeStyle = cfg.contactColor;
            ctx.lineWidth = cfg.gizmoLineWidth;
            ctx.strokeRect(
                cfg.half,
                cfg.half,
                cfg.width - cfg.half * cfg.half,
                cfg.height - cfg.half * cfg.half,
            );
            ctx.restore();
        }
        lastScaleHandle = {
            x: Math.max(
                cfg.padding,
                Math.min(cfg.width - cfg.padding, screen.envelope.x + screen.envelope.w),
            ),
            y: Math.max(cfg.padding, Math.min(cfg.floorY - cfg.padding, screen.envelope.y)),
        };
        drawCrosshair(ctx, pivotX, pivotY, dragState?.mode === cfg.dragModes.anchor);
        drawScaleHandle(
            ctx,
            lastScaleHandle.x,
            lastScaleHandle.y,
            dragState?.mode === cfg.dragModes.scale,
        );
        if (compareStock)
        {
            drawStockBadge(ctx);
        }
        onAnalysis?.({ placement: model, camera, screen, loaded: lastPlacement.loaded });
        return true;
    }

    function paint()
    {
        if (disposed || !ctx || !current)
        {
            return;
        }
        if (paintPlaced())
        {
            return;
        }
        const {
            rig,
            group,
            frame,
            prevFrame,
            idleFile,
            opponentFile,
            layers,
            compareStock,
        } = current;
        const anchorX = Number(rig.anchorX) || ZERO;
        const anchorY = Number(rig.anchorY) || ZERO;
        const poseScale = Number(group?.poseScale) || defaults.poseScale;
        const frameScale = Number(frame?.scale) || defaults.frameScale;
        const combatScale = Number(rig.combatScale) || defaults.combatScale;
        const totalScale = combatScale * poseScale * frameScale;
        const cx = cfg.width / cfg.half + anchorX + (Number(frame?.offsetX) || ZERO);
        const fy = cfg.floorY + anchorY + (Number(frame?.offsetY) || ZERO);

        drawGridAndFloor(ctx, layers);
        if (layers.backdrop)
        {
            drawBackdropPreview(ctx, paint);
        }
        if (layers.opponent && opponentFile)
        {
            const oppEntry = loadImage(opponentFile, paint);
            drawSpriteLayer(
                ctx,
                oppEntry,
                Math.round(cfg.width * cfg.opponentXRatio),
                cfg.floorY,
                ONE,
                cfg.opponentAlpha,
            );
        }
        if (layers.shadow)
        {
            ctx.save();
            ctx.fillStyle = cfg.shadowColor;
            ctx.beginPath();
            ctx.ellipse(
                cx,
                cfg.floorY + anchorY,
                cfg.shadowRx * totalScale,
                cfg.shadowRy,
                ZERO,
                ZERO,
                Math.PI * cfg.twoPi,
            );
            ctx.fill();
            ctx.restore();
        }
        let idleRect = null;
        if (layers.silhouette && idleFile)
        {
            const idleEntry = loadImage(idleFile, paint);
            idleRect = drawSpriteLayer(
                ctx,
                idleEntry,
                cfg.width / cfg.half,
                cfg.floorY,
                combatScale,
                cfg.silhouetteAlpha,
            );
        }
        if (layers.onion && prevFrame?.file)
        {
            const prevEntry = loadImage(prevFrame.file, paint);
            drawSpriteLayer(ctx, prevEntry, cx, fy, totalScale, cfg.onionAlpha);
        }
        let bodyRect = null;
        if (layers.body && frame?.file)
        {
            const mainEntry = loadImage(frame.file, paint);
            bodyRect = drawSpriteLayer(ctx, mainEntry, cx, fy, totalScale, ONE);
            if (!bodyRect)
            {
                ctx.save();
                ctx.fillStyle = cfg.placeholderColor;
                ctx.font = cfg.font;
                ctx.textAlign = cfg.alignCenter;
                ctx.textBaseline = cfg.baselineMiddle;
                ctx.fillText(
                    missingLabel || frame.file || strings.empty,
                    cfg.width / cfg.half,
                    cfg.height / cfg.half,
                );
                ctx.restore();
            }
        }
        const frameBounds = CachedSpriteBounds(frame?.file);
        const idleBounds = CachedSpriteBounds(idleFile);
        const report = AnalyzeFrameAnomalies(frameBounds, idleBounds, poseScale * frameScale);
        onAnalysis?.(report);

        if (layers.caliper)
        {
            const fallbackRect = bodyRect || {
                x: cx - cfg.shadowRx,
                y: fy - cfg.baseHeight * totalScale,
                w: cfg.shadowRx * cfg.half,
                h: cfg.baseHeight * totalScale,
            };
            drawHeadCaliper(ctx, idleRect, fallbackRect, report.headRatio);
        }
        if (layers.strike)
        {
            drawStrikeGuide(ctx, Boolean(frame?.isContact));
        }
        if (frame?.isContact)
        {
            ctx.save();
            ctx.strokeStyle = cfg.contactColor;
            ctx.lineWidth = cfg.gizmoLineWidth;
            ctx.strokeRect(
                cfg.half,
                cfg.half,
                cfg.width - cfg.half * cfg.half,
                cfg.height - cfg.half * cfg.half,
            );
            ctx.restore();
        }
        if (layers.landmarks && bodyRect)
        {
            drawLandmarkBox(ctx, bodyRect, frame?.file);
        }
        const pivotX = cfg.width / cfg.half + anchorX;
        const pivotY = cfg.floorY + anchorY;
        const scaleTopY = bodyRect
            ? bodyRect.y
            : (pivotY - cfg.baseHeight * totalScale);
        const scaleRightX = bodyRect
            ? (bodyRect.x + bodyRect.w)
            : (pivotX + cfg.shadowRx * totalScale);
        lastScaleHandle = {
            x: Math.max(cfg.padding, Math.min(cfg.width - cfg.padding, scaleRightX)),
            y: Math.max(cfg.padding, Math.min(cfg.floorY - cfg.padding, scaleTopY)),
        };
        drawCrosshair(ctx, pivotX, pivotY, dragState?.mode === cfg.dragModes.anchor);
        drawScaleHandle(
            ctx,
            lastScaleHandle.x,
            lastScaleHandle.y,
            dragState?.mode === cfg.dragModes.scale,
        );
        if (compareStock)
        {
            drawStockBadge(ctx);
        }
    }

    function removeDragListeners()
    {
        globalThis.window?.removeEventListener(DomEvent.PointerMove, onMove);
        globalThis.window?.removeEventListener(DomEvent.PointerUp, onUp);
        globalThis.window?.removeEventListener(DomEvent.PointerCancel, cancelInteraction);
    }

    function cancelInteraction()
    {
        const cancelled = dragState;
        dragState = null;
        removeDragListeners();
        if (cancelled)
        {
            current = cancelled.baseCurrent;
            try
            {
                cancelled.ownership?.release();
            }
            finally
            {
                onDragCancel?.();
            }
        }
    }

    function cancelInvalidInteraction()
    {
        if (dragState?.isCurrent && !dragState.isCurrent())
        {
            cancelInteraction();
        }
    }

    function withDragPreview(next)
    {
        if (!dragState)
        {
            return next;
        }
        if (dragState.mode === cfg.dragModes.scale)
        {
            const poseScale = dragState.lastPoseScale ?? dragState.basePoseScale;
            return {
                ...next,
                group: { ...next.group, poseScale },
                draft: { ...next.draft, group: { ...next.draft?.group, poseScale } },
            };
        }
        const anchorX = dragState.lastX ?? dragState.baseX;
        const anchorY = dragState.lastY ?? dragState.baseY;
        return {
            ...next,
            rig: { ...next.rig, anchorX, anchorY },
            draft: { ...next.draft, rig: { ...next.draft?.rig, anchorX, anchorY } },
        };
    }

    const onMove = (event) =>
    {
        cancelInvalidInteraction();
        if (!dragState || !current)
        {
            return;
        }
        const dx = (event.clientX - dragState.startX) * dragState.scaleX;
        const dy = (event.clientY - dragState.startY) * dragState.scaleY;
        if (dragState.mode === cfg.dragModes.scale)
        {
            const projection = (dx * dragState.handleX + dy * dragState.handleY)
                / (dragState.handleX ** cfg.half + dragState.handleY ** cfg.half || ONE);
            const rawNext = dragState.logicalDensity
                ? dragState.basePoseScale * (ONE + projection)
                : dragState.basePoseScale - dy / cfg.baseHeight;
            const clamped = Math.max(limits.minPoseScale, Math.min(limits.maxPoseScale, rawNext));
            const rounded = Number(clamped.toFixed(limits.scaleDecimals));
            dragState.lastPoseScale = rounded;
            current = {
                ...current,
                group: { ...(current.group ?? {}), poseScale: rounded },
                draft: { ...current.draft, group: { poseScale: rounded } },
            };
            paint();
            onScalePreview?.(rounded);
            return;
        }
        const nextX = Math.max(
            limits.minAnchor,
            Math.min(
                limits.maxAnchor,
                Math.round(dragState.baseX + dx / (dragState.logicalDensity || ONE)),
            ),
        );
        const nextY = Math.max(
            limits.minAnchor,
            Math.min(
                limits.maxAnchor,
                Math.round(dragState.baseY + dy / (dragState.logicalDensity || ONE)),
            ),
        );
        dragState.lastX = nextX;
        dragState.lastY = nextY;
        current = {
            ...current,
            draft: { ...current.draft, rig: { anchorX: nextX, anchorY: nextY } },
            rig: {
                ...current.rig,
                anchorX: nextX,
                anchorY: nextY,
            },
        };
        paint();
        onAnchorPreview?.(nextX, nextY);
    };

    const onUp = () =>
    {
        cancelInvalidInteraction();
        removeDragListeners();
        if (!dragState)
        {
            return;
        }
        const finished = dragState;
        dragState = null;
        try
        {
            paint();
            if (finished.mode === cfg.dragModes.scale)
            {
                const finalScale = finished.lastPoseScale ?? finished.basePoseScale;
                if (finalScale !== finished.basePoseScale)
                {
                    onScaleDrag?.(finalScale);
                }
                return;
            }
            const finalX = finished.lastX ?? finished.baseX;
            const finalY = finished.lastY ?? finished.baseY;
            if (finalX !== finished.baseX || finalY !== finished.baseY)
            {
                onAnchorDrag?.(finalX, finalY);
            }
        }
        finally
        {
            finished.ownership?.release();
        }
    };

    const onDown = (event) =>
    {
        if (disposed || dragState || !current || current.interactive === false)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        let ownership = null;
        try
        {
            ownership = onDragStart?.();
            if (disposed || !current)
            {
                ownership?.release();
                return;
            }
            const rect = canvas.getBoundingClientRect();
            const scaleX = cfg.width / (rect.width || cfg.width);
            const scaleY = cfg.height / (rect.height || cfg.height);
            const localX = (event.clientX - rect.left) * scaleX;
            const localY = (event.clientY - rect.top) * scaleY;
            const distScale = Math.hypot(localX - lastScaleHandle.x, localY - lastScaleHandle.y);
            const mode = distScale <= cfg.handleHitRadius
                ? cfg.dragModes.scale
                : cfg.dragModes.anchor;
            dragState = {
                baseCurrent: current,
                isCurrent: current.isCurrent,
                ownership,
                mode,
                startX: event.clientX,
                startY: event.clientY,
                scaleX,
                scaleY,
                logicalDensity: lastPlacement?.camera.density,
                handleX: lastScaleHandle.x - (lastPlacement?.screen.root[ZERO]
                    ?? cfg.width / cfg.half),
                handleY: lastScaleHandle.y - (lastPlacement?.screen.root[ONE] ?? cfg.floorY),
                baseX: Number(current.rig.anchorX) || ZERO,
                baseY: Number(current.rig.anchorY) || ZERO,
                basePoseScale: lastPlacement?.model.group?.poseScale
                    ?? (Number(current.group?.poseScale) || defaults.poseScale),
            };
            globalThis.window?.addEventListener(DomEvent.PointerMove, onMove);
            globalThis.window?.addEventListener(DomEvent.PointerUp, onUp);
            globalThis.window?.addEventListener(DomEvent.PointerCancel, cancelInteraction);
            paint();
        }
        catch (error)
        {
            const failedOwnership = dragState?.ownership || ownership;
            dragState = null;
            removeDragListeners();
            try
            {
                failedOwnership?.release();
            }
            finally
            {
                throw error;
            }
        }
    };
    canvas.addEventListener(DomEvent.PointerDown, onDown);

    function dispose()
    {
        if (!disposed)
        {
            disposed = true;
            ReleaseSpriteImageCallback(paint);
            removeDragListeners();
            canvas.removeEventListener(DomEvent.PointerDown, onDown);
            current = null;
            const ownership = dragState?.ownership;
            dragState = null;
            lastPlacement = null;
            ownership?.release();
        }
    }
    canvas.Dispose = dispose;

    return {
        node: canvas,
        get placement()
        {
            return lastPlacement;
        },
        cancelInvalidInteraction,
        dispose,
        render(next)
        {
            cancelInvalidInteraction();
            current = withDragPreview(next);
            paint();
            if (dragState?.mode === cfg.dragModes.scale)
            {
                onScalePreview?.(dragState.lastPoseScale ?? dragState.basePoseScale);
            }
            else if (dragState)
            {
                onAnchorPreview?.(
                    dragState.lastX ?? dragState.baseX,
                    dragState.lastY ?? dragState.baseY,
                );
            }
        },
    };
}

/** Builds the Shared-Baseline Lineup & Height Ruler Audit strip for all groups of an actor. */
export function BuildSpriteLineupView({
    rig,
    activeGroupId,
    idleFile,
    onSelectGroup,
    onApplyPreset,
    selectionForGroup,
    pendingLabel,
    ...selection
})
{
    const wrap = El(DomTag.Div, classes.lineupWrap);
    const previews = new Set();
    wrap.Dispose = () =>
    {
        previews.forEach(preview => preview.dispose());
        previews.clear();
    };
    const head = El(DomTag.Div, classes.panelHead);
    head.append(
        El(DomTag.Span, classes.panelTitle, textOf(stKeys.lineupTitle)),
        El(DomTag.Span, classes.panelMeta, textOf(stKeys.lineupHint)),
    );
    const ruler = El(DomTag.Div, classes.lineupRuler);
    for (const tick of cfg.rulerTicks)
    {
        ruler.append(El(DomTag.Span, classes.badge, [tick, strings.pctSuffix].join(strings.empty)));
    }
    const strip = El(DomTag.Div, classes.lineupStrip);
    const idleBounds = CachedSpriteBounds(idleFile);
    for (const [groupId, group] of Object.entries(rig.groups ?? {}))
    {
        const card = El(DomTag.Div, classes.lineupCard);
        card.dataset[config.attributes.groupId] = groupId;
        card.classList.toggle(classes.active, groupId === activeGroupId);
        card.addEventListener(DomEvent.Click, () => onSelectGroup(groupId));
        const stage = El(DomTag.Div, classes.lineupStage);
        const firstFrame = group?.frames?.[ZERO];
        const poseScale = Number(group?.poseScale) || defaults.poseScale;
        const query = SpriteFrameQuery(
            {
                ...selection,
                file: undefined,
                frame: undefined,
                ...selectionForGroup?.(groupId),
                groupId,
                group,
                targetDurationMs: (group.frames?.length || ZERO) * limits.defaultFrameMs,
            },
            firstFrame,
            ZERO,
        );
        const placed = FramePlacement(query);
        if (placed)
        {
            const preview = CreateSpriteStudioCanvas({ pendingLabel });
            previews.add(preview);
            preview.node.style.width = cfg.lineupCanvasWidth;
            preview.node.style.height = cfg.lineupCanvasHeight;
            preview.render({
                ...query,
                rig,
                group,
                groupId,
                frameIndex: ZERO,
                targetDurationMs: (group.frames?.length || ZERO) * limits.defaultFrameMs,
                frame: firstFrame,
                idleFile,
                interactive: false,
                layers: {
                    ...defaults.defaultLayerState,
                    caliper: false,
                    silhouette: false,
                    landmarks: false,
                    onion: false,
                },
            });
            stage.append(preview.node);
        }
        else if (firstFrame?.file)
        {
            const img = El(DomTag.Image, classes.lineupImg);
            img.src = firstFrame.file;
            img.alt = group.label || groupId;
            img.style.height = [Math.round(poseScale * limits.percentScale), strings.pctSuffix]
                .join(strings.empty);
            stage.append(img);
        }
        const report = AnalyzeFrameAnomalies(
            CachedSpriteBounds(firstFrame?.file),
            idleBounds,
            poseScale,
        );
        const meta = El(DomTag.Div, classes.galleryBadges);
        meta.append(
            El(
                DomTag.Span,
                classes.badgeAccent,
                [poseScale.toFixed(limits.scaleDecimals), strings.xSuffix].join(strings.empty),
            ),
        );
        for (const anom of placed ? [] : report.anomalies)
        {
            meta.append(El(DomTag.Span, classes.badgeWarn, textOf(anKeys[anom.kind], anom)));
        }
        const quickRow = El(DomTag.Div, classes.pills);
        for (const preset of config.posePresets)
        {
            const pBtn = El(
                DomTag.Button,
                classes.pillBtn,
                textOf([textKeys.inspector.posePresetsPrefix, preset.id].join(separators.dot)),
            );
            pBtn.type = InputType.button;
            pBtn.classList.toggle(
                classes.active,
                (group?.poseType || defaults.poseType) === preset.id,
            );
            pBtn.addEventListener(DomEvent.Click, (event) =>
            {
                event.stopPropagation();
                onApplyPreset(groupId, preset);
            });
            quickRow.append(pBtn);
        }
        card.append(
            stage,
            El(DomTag.Div, classes.galleryName, group?.label || groupId),
            meta,
            quickRow,
        );
        strip.append(card);
    }
    wrap.append(head, ruler, strip);
    return wrap;
}
