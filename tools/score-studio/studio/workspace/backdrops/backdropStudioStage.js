// Unity-style interactive <canvas> Combat Backdrop Viewport & Looping Layer Preview Stage V2:
// - 4-corner draggable Camera Crop Resize Handles + interior pan (60 FPS without teardown).
// - Move Selected Layer tool (drag layer offsetX/offsetY directly on canvas with Shift-snap).
// - Fighter & HUD Safe-Zone Overlay (Player, Enemies, Top HUD, Bottom Card Hand) + Multi-Aspect
//   nested safe frames (Desktop 16:9, Wide 21:9, Mobile).
// - 50% Offset Loop Seam Checker + interactive Parallax Scrub / Hover Pan + Solo layer isolation
//   + A/B Stock Compare badge!
import { El } from '../kit/el.js';
import config from './backdropStudioConfig.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';

const {
    classes,
    events,
    tools,
    defaults,
    safeZones,
    viewportPresets,
    stage: cfg,
    motionIds,
    limits,
    strings,
} = config;

const ZERO = defaults.zero;
const ONE = defaults.one;
const imageCache = new Map();

function loadImage(src, onReady)
{
    if (!src)
    {
        return null;
    }
    const cached = imageCache.get(src);
    if (cached)
    {
        return cached;
    }
    const entry = {
        img: new globalThis.Image(),
        loaded: false,
        failed: false,
    };
    entry.img.addEventListener(events.load, () =>
    {
        entry.loaded = true;
        onReady?.();
    });
    entry.img.addEventListener(DomEvent.Error, () =>
    {
        entry.failed = true;
        onReady?.();
    });
    entry.img.src = src;
    imageCache.set(src, entry);
    return entry;
}

function drawLoopLayer(ctx, img, layer, elapsedMs, drawW, drawH, seamCheck)
{
    const dur = Math.max(limits.minDuration, Number(layer.loop?.durationMs) || limits.defaultDuration);
    const phase = (elapsedMs % dur) / dur;
    const seamOffset = seamCheck ? (drawW * cfg.seamShiftRatio) : ZERO;
    const dx = ((Number(layer.loop?.speedX) || ZERO) * phase + seamOffset) % drawW;
    const dy = ((Number(layer.loop?.speedY) || ZERO) * phase) % drawH;
    const ox = (Number(layer.offsetX) || ZERO) + dx;
    const oy = (Number(layer.offsetY) || ZERO) + dy;
    const startX = layer.loop?.repeatX ? ((ox % drawW) - drawW) : ox;
    const endX = layer.loop?.repeatX ? (cfg.width + drawW) : (ox + ONE);
    const startY = layer.loop?.repeatY ? ((oy % drawH) - drawH) : oy;
    const endY = layer.loop?.repeatY ? (cfg.height + drawH) : (oy + ONE);
    for (let x = startX; x < endX; x += drawW)
    {
        for (let y = startY; y < endY; y += drawH)
        {
            ctx.drawImage(img, x, y, drawW, drawH);
        }
    }
}

function drawLayerPlaceholder(ctx, layer, index, selectedId)
{
    const isSel = layer.id === selectedId;
    ctx.save();
    ctx.strokeStyle = isSel ? cfg.cropHandleColor : cfg.layerBoxColor;
    ctx.lineWidth = cfg.lineWidth;
    ctx.setLineDash(cfg.dash);
    const pad = cfg.labelPad * (index + ONE);
    const rowH = cfg.handleSize * cfg.half + cfg.labelPad;
    const labelY = cfg.labelPad + index * rowH;
    ctx.strokeRect(
        pad,
        pad,
        Math.max(cfg.handleSize, cfg.width - pad * cfg.half),
        Math.max(cfg.handleSize, cfg.height - pad * cfg.half),
    );
    ctx.fillStyle = cfg.labelBg;
    ctx.fillRect(pad, labelY, cfg.width / cfg.half, rowH);
    ctx.fillStyle = cfg.labelColor;
    ctx.font = cfg.font;
    ctx.textAlign = cfg.alignLeft;
    ctx.textBaseline = cfg.baselineTop;
    ctx.fillText(layer.label || layer.id, pad + cfg.labelPad, labelY + cfg.labelPad / cfg.half);
    ctx.restore();
}

function drawSafeZones(ctx, vp)
{
    const rx = vp.x * cfg.width;
    const ry = vp.y * cfg.height;
    const rw = vp.width * cfg.width;
    const rh = vp.height * cfg.height;
    const floorY = ry + rh * (ONE - (vp.floorPercent / limits.percentScale));
    ctx.save();
    // Top HUD & Bottom Card Hand Safe Bands
    ctx.fillStyle = cfg.hudZoneFill;
    ctx.strokeStyle = cfg.hudZoneStroke;
    ctx.lineWidth = cfg.lineWidth;
    const topH = rh * safeZones.topHudHeightFrac;
    const handH = rh * safeZones.handZoneHeightFrac;
    ctx.fillRect(rx, ry, rw, topH);
    ctx.strokeRect(rx, ry, rw, topH);
    ctx.fillRect(rx, ry + rh - handH, rw, handH);
    ctx.strokeRect(rx, ry + rh - handH, rw, handH);
    // Player silhouette box grounded on floor horizon
    const p = safeZones.playerBox;
    const pw = rw * p.wFrac;
    const ph = rh * p.hFrac;
    const px = rx + rw * p.xFrac - pw / cfg.half;
    ctx.fillStyle = cfg.fighterFill;
    ctx.strokeStyle = cfg.fighterStroke;
    ctx.fillRect(px, floorY - ph, pw, ph);
    ctx.strokeRect(px, floorY - ph, pw, ph);
    // Enemy formation silhouette boxes grounded on floor horizon
    ctx.fillStyle = cfg.enemyFill;
    ctx.strokeStyle = cfg.enemyStroke;
    for (const enemy of safeZones.enemyBoxes)
    {
        const ew = rw * enemy.wFrac;
        const eh = rh * enemy.hFrac;
        const ex = rx + rw * enemy.xFrac - ew / cfg.half;
        ctx.fillRect(ex, floorY - eh, ew, eh);
        ctx.strokeRect(ex, floorY - eh, ew, eh);
    }
    ctx.restore();
}

function drawMultiAspectGuides(ctx)
{
    ctx.save();
    ctx.strokeStyle = cfg.multiAspectStroke;
    ctx.lineWidth = cfg.lineWidth;
    ctx.setLineDash(cfg.dash);
    for (const preset of viewportPresets)
    {
        ctx.strokeRect(
            preset.x * cfg.width,
            preset.y * cfg.height,
            preset.width * cfg.width,
            preset.height * cfg.height,
        );
    }
    ctx.restore();
}

function drawViewportMaskAndCrop(ctx, vp)
{
    const rx = vp.x * cfg.width;
    const ry = vp.y * cfg.height;
    const rw = vp.width * cfg.width;
    const rh = vp.height * cfg.height;
    ctx.save();
    ctx.fillStyle = cfg.maskColor;
    ctx.fillRect(ZERO, ZERO, cfg.width, ry);
    ctx.fillRect(ZERO, ry + rh, cfg.width, cfg.height - ry - rh);
    ctx.fillRect(ZERO, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, cfg.width - rx - rw, rh);
    ctx.strokeStyle = cfg.cropStroke;
    ctx.lineWidth = cfg.cropLineWidth;
    ctx.strokeRect(rx, ry, rw, rh);
    const floorY = ry + rh * (ONE - (vp.floorPercent / limits.percentScale));
    ctx.strokeStyle = cfg.floorColor;
    ctx.setLineDash(cfg.dash);
    ctx.beginPath();
    ctx.moveTo(rx, floorY);
    ctx.lineTo(rx + rw, floorY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = cfg.cropHandleColor;
    const hs = cfg.handleSize;
    const corners = [
        [rx, ry],
        [rx + rw, ry],
        [rx, ry + rh],
        [rx + rw, ry + rh],
    ];
    for (const [cx, cy] of corners)
    {
        ctx.fillRect(cx - hs / cfg.half, cy - hs / cfg.half, hs, hs);
    }
    ctx.restore();
}

function drawSeamGuide(ctx)
{
    const midX = Math.round(cfg.width * cfg.seamShiftRatio);
    ctx.save();
    ctx.strokeStyle = cfg.seamLineColor;
    ctx.lineWidth = cfg.cropLineWidth;
    ctx.setLineDash(cfg.dash);
    ctx.beginPath();
    ctx.moveTo(midX, ZERO);
    ctx.lineTo(midX, cfg.height);
    ctx.stroke();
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

function roundFrac(value)
{
    return Math.round(value * limits.percentScale) / limits.percentScale;
}

/** Creates the interactive Unity-style Backdrop Viewport <canvas> with 4-corner resize & Move Layer tool. */
export function CreateBackdropStageCanvas({
    onViewportPreview,
    onViewportCommit,
    onLayerOffsetCommit,
})
{
    const canvas = El(DomTag.Canvas, classes.stageCanvas);
    canvas.width = cfg.width;
    canvas.height = cfg.height;
    const ctx = canvas.getContext(cfg.twoD);
    let current = null;
    let dragState = null;
    let pointerNorm = { x: ZERO, y: ZERO };
    let rafId = ZERO;
    const startEpoch = performance.now();

    function paint(now = performance.now())
    {
        if (!ctx || !current?.scene)
        {
            return;
        }
        const {
            scene,
            selectedLayerId,
            soloLayerId,
            playingLoop,
            showSafeZones,
            showMultiAspect,
            seamCheck,
            compareStock,
            parallaxScrub,
        } = current;
        const vp = scene.viewport;
        const grad = ctx.createLinearGradient(ZERO, ZERO, ZERO, cfg.height);
        grad.addColorStop(ZERO, cfg.bgTop);
        grad.addColorStop(ONE, cfg.bgBottom);
        ctx.fillStyle = grad;
        ctx.fillRect(ZERO, ZERO, cfg.width, cfg.height);
        const elapsed = playingLoop ? (now - startEpoch) : ZERO;
        const effectivePanX = parallaxScrub || pointerNorm.x;
        const layers = (scene.layers ?? []).filter((layer) =>
        {
            if (soloLayerId)
            {
                return layer.id === soloLayerId;
            }
            return layer.visible !== false;
        });
        layers.forEach((layer, idx) =>
        {
            const entry = loadImage(layer.asset, () => paint());
            ctx.save();
            ctx.globalAlpha = Number(layer.opacity ?? ONE);
            if (entry?.loaded && entry.img.naturalWidth)
            {
                const scale = (Number(layer.scale) || ONE) * (vp.zoom || ONE);
                const drawW = cfg.width * scale;
                const drawH = cfg.height * scale;
                if (layer.motionMode === motionIds.loop)
                {
                    drawLoopLayer(ctx, entry.img, layer, elapsed, drawW, drawH, Boolean(seamCheck));
                }
                else
                {
                    const px = layer.motionMode === motionIds.parallax
                        ? effectivePanX * (Number(layer.parallaxDepth) || ZERO) * cfg.parallaxPx
                        : ZERO;
                    const py = layer.motionMode === motionIds.parallax
                        ? pointerNorm.y * (Number(layer.parallaxDepth) || ZERO) * cfg.parallaxPx
                        : ZERO;
                    const x = (cfg.width - drawW) / cfg.half + (Number(layer.offsetX) || ZERO) + px;
                    const y = (cfg.height - drawH) / cfg.half + (Number(layer.offsetY) || ZERO) + py;
                    ctx.drawImage(entry.img, x, y, drawW, drawH);
                }
            }
            else
            {
                drawLayerPlaceholder(ctx, layer, idx, selectedLayerId);
            }
            ctx.restore();
        });
        if (showMultiAspect)
        {
            drawMultiAspectGuides(ctx);
        }
        drawViewportMaskAndCrop(ctx, vp);
        if (showSafeZones)
        {
            drawSafeZones(ctx, vp);
        }
        if (seamCheck)
        {
            drawSeamGuide(ctx);
        }
        if (compareStock)
        {
            drawStockBadge(ctx);
        }
    }

    function stopLoop()
    {
        if (rafId)
        {
            cancelAnimationFrame(rafId);
            rafId = ZERO;
        }
    }

    function ensureLoop()
    {
        stopLoop();
        const hasLoop = current?.playingLoop
            && (current.scene?.layers ?? []).some((l) => l.visible !== false && l.motionMode === motionIds.loop);
        if (!hasLoop)
        {
            return;
        }
        const step = (ts) =>
        {
            if (!canvas.isConnected || !current?.playingLoop)
            {
                rafId = ZERO;
                return;
            }
            paint(ts);
            rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
    }

    const onMove = (event) =>
    {
        if (!dragState || !current?.scene)
        {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const normDx = (event.clientX - dragState.startX) / (rect.width || cfg.width);
        const normDy = (event.clientY - dragState.startY) / (rect.height || cfg.height);
        if (dragState.mode === cfg.dragModes.moveLayer)
        {
            const rawX = Math.round(dragState.baseOffsetX + normDx * cfg.width);
            const rawY = Math.round(dragState.baseOffsetY + normDy * cfg.height);
            const snapX = event.shiftKey && Math.abs(rawX) <= cfg.snapThresholdPx ? ZERO : rawX;
            const snapY = event.shiftKey && Math.abs(rawY) <= cfg.snapThresholdPx ? ZERO : rawY;
            const clampedX = Math.max(limits.minOffset, Math.min(limits.maxOffset, snapX));
            const clampedY = Math.max(limits.minOffset, Math.min(limits.maxOffset, snapY));
            dragState.lastOffsetX = clampedX;
            dragState.lastOffsetY = clampedY;
            current = {
                ...current,
                scene: {
                    ...current.scene,
                    layers: (current.scene.layers ?? []).map((layer) => (
                        layer.id === dragState.layerId
                            ? { ...layer, offsetX: clampedX, offsetY: clampedY }
                            : layer
                    )),
                },
            };
            paint();
            return;
        }
        const vp = { ...dragState.baseVp };
        if (dragState.mode === cfg.dragModes.pan)
        {
            vp.x = roundFrac(Math.max(ZERO, Math.min(ONE - vp.width, vp.x + normDx)));
            vp.y = roundFrac(Math.max(ZERO, Math.min(ONE - vp.height, vp.y + normDy)));
        }
        else
        {
            let left = vp.x;
            let top = vp.y;
            let right = vp.x + vp.width;
            let bottom = vp.y + vp.height;
            if (dragState.mode === cfg.dragModes.tl || dragState.mode === cfg.dragModes.bl)
            {
                left = Math.max(ZERO, Math.min(right - limits.minCrop, left + normDx));
            }
            if (dragState.mode === cfg.dragModes.tr || dragState.mode === cfg.dragModes.br)
            {
                right = Math.min(ONE, Math.max(left + limits.minCrop, right + normDx));
            }
            if (dragState.mode === cfg.dragModes.tl || dragState.mode === cfg.dragModes.tr)
            {
                top = Math.max(ZERO, Math.min(bottom - limits.minCrop, top + normDy));
            }
            if (dragState.mode === cfg.dragModes.bl || dragState.mode === cfg.dragModes.br)
            {
                bottom = Math.min(ONE, Math.max(top + limits.minCrop, bottom + normDy));
            }
            vp.x = roundFrac(left);
            vp.y = roundFrac(top);
            vp.width = roundFrac(right - left);
            vp.height = roundFrac(bottom - top);
        }
        dragState.lastVp = vp;
        current = {
            ...current,
            scene: {
                ...current.scene,
                viewport: vp,
            },
        };
        paint();
        onViewportPreview?.(vp);
    };

    const onUp = () =>
    {
        globalThis.window?.removeEventListener(DomEvent.PointerMove, onMove);
        globalThis.window?.removeEventListener(DomEvent.PointerUp, onUp);
        if (!dragState)
        {
            return;
        }
        const finished = dragState;
        dragState = null;
        if (finished.mode === cfg.dragModes.moveLayer)
        {
            const fx = finished.lastOffsetX ?? finished.baseOffsetX;
            const fy = finished.lastOffsetY ?? finished.baseOffsetY;
            if (fx !== finished.baseOffsetX || fy !== finished.baseOffsetY)
            {
                onLayerOffsetCommit?.(finished.layerId, fx, fy);
            }
            return;
        }
        const finalVp = finished.lastVp;
        if (finalVp && (
            finalVp.x !== finished.baseVp.x
            || finalVp.y !== finished.baseVp.y
            || finalVp.width !== finished.baseVp.width
            || finalVp.height !== finished.baseVp.height
        ))
        {
            onViewportCommit?.(finalVp);
        }
    };

    canvas.addEventListener(DomEvent.PointerMove, (event) =>
    {
        if (dragState)
        {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        pointerNorm = {
            x: ((event.clientX - rect.left) / (rect.width || cfg.width)) * cfg.half - ONE,
            y: ((event.clientY - rect.top) / (rect.height || cfg.height)) * cfg.half - ONE,
        };
        if (!rafId)
        {
            paint();
        }
    });

    canvas.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (!current?.scene)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const rect = canvas.getBoundingClientRect();
        const scaleX = cfg.width / (rect.width || cfg.width);
        const scaleY = cfg.height / (rect.height || cfg.height);
        const localX = (event.clientX - rect.left) * scaleX;
        const localY = (event.clientY - rect.top) * scaleY;
        const vp = current.scene.viewport;

        if (current.stageTool === tools.moveLayer && current.selectedLayerId)
        {
            const target = (current.scene.layers ?? []).find((l) => l.id === current.selectedLayerId);
            if (target && !target.locked)
            {
                dragState = {
                    mode: cfg.dragModes.moveLayer,
                    layerId: target.id,
                    startX: event.clientX,
                    startY: event.clientY,
                    baseOffsetX: Number(target.offsetX) || ZERO,
                    baseOffsetY: Number(target.offsetY) || ZERO,
                };
                globalThis.window?.addEventListener(DomEvent.PointerMove, onMove);
                globalThis.window?.addEventListener(DomEvent.PointerUp, onUp);
                return;
            }
        }

        const rx = vp.x * cfg.width;
        const ry = vp.y * cfg.height;
        const rw = vp.width * cfg.width;
        const rh = vp.height * cfg.height;
        const cornerMap = [
            [cfg.dragModes.tl, rx, ry],
            [cfg.dragModes.tr, rx + rw, ry],
            [cfg.dragModes.bl, rx, ry + rh],
            [cfg.dragModes.br, rx + rw, ry + rh],
        ];
        let mode = cfg.dragModes.pan;
        for (const [m, cx, cy] of cornerMap)
        {
            if (Math.hypot(localX - cx, localY - cy) <= cfg.handleHitRadius)
            {
                mode = m;
                break;
            }
        }
        dragState = {
            mode,
            startX: event.clientX,
            startY: event.clientY,
            baseVp: { ...vp },
        };
        globalThis.window?.addEventListener(DomEvent.PointerMove, onMove);
        globalThis.window?.addEventListener(DomEvent.PointerUp, onUp);
    });

    return {
        node: canvas,
        dispose: stopLoop,
        render(next)
        {
            current = next;
            paint();
            ensureLoop();
        },
    };
}
