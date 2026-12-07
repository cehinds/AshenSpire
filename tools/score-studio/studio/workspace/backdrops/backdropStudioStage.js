// Unity-style interactive <canvas> Combat Backdrop Viewport & Looping Layer Preview Stage:
// draws rear & foreground layers (Fixed, Parallax, or live animated Looping Scroll), floor
// horizon guide, dimmed out-of-bounds viewport mask, and a draggable Camera Crop Frame!
import { El } from '../kit/el.js';
import config from './backdropStudioConfig.json' with { type: 'json' };

const {
    tags,
    classes,
    events,
    stage: cfg,
    motionIds,
    limits,
} = config;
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
    entry.img.addEventListener(events.error, () =>
    {
        entry.failed = true;
        onReady?.();
    });
    entry.img.src = src;
    imageCache.set(src, entry);
    return entry;
}

function drawLoopLayer(ctx, img, layer, elapsedMs, drawW, drawH)
{
    const dur = Math.max(limits.minDuration, Number(layer.loop?.durationMs) || limits.defaultDuration);
    const phase = (elapsedMs % dur) / dur;
    const dx = ((Number(layer.loop?.speedX) || 0) * phase) % drawW;
    const dy = ((Number(layer.loop?.speedY) || 0) * phase) % drawH;
    const ox = (Number(layer.offsetX) || 0) + dx;
    const oy = (Number(layer.offsetY) || 0) + dy;
    const startX = layer.loop?.repeatX ? ((ox % drawW) - drawW) : ox;
    const endX = layer.loop?.repeatX ? (cfg.width + drawW) : (ox + 1);
    const startY = layer.loop?.repeatY ? ((oy % drawH) - drawH) : oy;
    const endY = layer.loop?.repeatY ? (cfg.height + drawH) : (oy + 1);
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
    const pad = cfg.labelPad * (index + 1);
    const rowH = cfg.handleSize * cfg.half + cfg.labelPad;
    const labelY = cfg.labelPad + index * rowH;
    ctx.strokeRect(pad, pad, Math.max(cfg.handleSize, cfg.width - pad * cfg.half), Math.max(cfg.handleSize, cfg.height - pad * cfg.half));
    ctx.fillStyle = cfg.labelBg;
    ctx.fillRect(pad, labelY, cfg.width / cfg.half, rowH);
    ctx.fillStyle = cfg.labelColor;
    ctx.font = cfg.font;
    ctx.textAlign = cfg.alignLeft;
    ctx.textBaseline = cfg.baselineTop;
    ctx.fillText(layer.label || layer.id, pad + cfg.labelPad, labelY + cfg.labelPad / cfg.half);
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
    ctx.fillRect(0, 0, cfg.width, ry);
    ctx.fillRect(0, ry + rh, cfg.width, cfg.height - ry - rh);
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, cfg.width - rx - rw, rh);
    ctx.strokeStyle = cfg.cropStroke;
    ctx.lineWidth = cfg.cropLineWidth;
    ctx.strokeRect(rx, ry, rw, rh);
    const floorY = ry + rh * (1 - (vp.floorPercent / limits.percentScale));
    ctx.strokeStyle = cfg.floorColor;
    ctx.setLineDash(cfg.dash);
    ctx.beginPath();
    ctx.moveTo(rx, floorY);
    ctx.lineTo(rx + rw, floorY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = cfg.cropHandleColor;
    const hs = cfg.handleSize;
    ctx.fillRect(rx - hs / cfg.half, ry - hs / cfg.half, hs, hs);
    ctx.fillRect(rx + rw - hs / cfg.half, ry + rh - hs / cfg.half, hs, hs);
    ctx.restore();
}

/** Creates the interactive Unity-style Backdrop Viewport <canvas> with draggable Camera Frame. */
export function CreateBackdropStageCanvas({
    onViewportPreview,
    onViewportCommit,
})
{
    const canvas = El(tags.canvas, classes.stageCanvas);
    canvas.width = cfg.width;
    canvas.height = cfg.height;
    const ctx = canvas.getContext(cfg.twoD);
    let current = null;
    let dragOrigin = null;
    let pointerNorm = { x: 0, y: 0 };
    let rafId = 0;
    const startEpoch = performance.now();

    function paint(now = performance.now())
    {
        if (!ctx || !current?.scene)
        {
            return;
        }
        const { scene, selectedLayerId, playingLoop } = current;
        const vp = scene.viewport;
        const grad = ctx.createLinearGradient(0, 0, 0, cfg.height);
        grad.addColorStop(0, cfg.bgTop);
        grad.addColorStop(1, cfg.bgBottom);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cfg.width, cfg.height);
        const elapsed = playingLoop ? (now - startEpoch) : 0;
        const layers = (scene.layers ?? []).filter((layer) => layer.visible !== false);
        layers.forEach((layer, idx) =>
        {
            const entry = loadImage(layer.asset, () => paint());
            ctx.save();
            ctx.globalAlpha = Number(layer.opacity ?? 1);
            if (entry?.loaded && entry.img.naturalWidth)
            {
                const scale = (Number(layer.scale) || 1) * (vp.zoom || 1);
                const drawW = cfg.width * scale;
                const drawH = cfg.height * scale;
                if (layer.motionMode === motionIds.loop)
                {
                    drawLoopLayer(ctx, entry.img, layer, elapsed, drawW, drawH);
                }
                else
                {
                    const px = layer.motionMode === motionIds.parallax
                        ? pointerNorm.x * (Number(layer.parallaxDepth) || 0) * cfg.parallaxPx
                        : 0;
                    const py = layer.motionMode === motionIds.parallax
                        ? pointerNorm.y * (Number(layer.parallaxDepth) || 0) * cfg.parallaxPx
                        : 0;
                    const x = (cfg.width - drawW) / cfg.half + (Number(layer.offsetX) || 0) + px;
                    const y = (cfg.height - drawH) / cfg.half + (Number(layer.offsetY) || 0) + py;
                    ctx.drawImage(entry.img, x, y, drawW, drawH);
                }
            }
            else
            {
                drawLayerPlaceholder(ctx, layer, idx, selectedLayerId);
            }
            ctx.restore();
        });
        drawViewportMaskAndCrop(ctx, vp);
    }

    function stopLoop()
    {
        if (rafId)
        {
            cancelAnimationFrame(rafId);
            rafId = 0;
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
                rafId = 0;
                return;
            }
            paint(ts);
            rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
    }

    const onMove = (event) =>
    {
        if (!dragOrigin || !current?.scene)
        {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        const dx = (event.clientX - dragOrigin.startX) / (rect.width || cfg.width);
        const dy = (event.clientY - dragOrigin.startY) / (rect.height || cfg.height);
        const vp = current.scene.viewport;
        const nextX = Math.max(0, Math.min(1 - vp.width, dragOrigin.baseX + dx));
        const nextY = Math.max(0, Math.min(1 - vp.height, dragOrigin.baseY + dy));
        const roundedX = Math.round(nextX * limits.percentScale) / limits.percentScale;
        const roundedY = Math.round(nextY * limits.percentScale) / limits.percentScale;
        dragOrigin.lastX = roundedX;
        dragOrigin.lastY = roundedY;
        current = {
            ...current,
            scene: {
                ...current.scene,
                viewport: {
                    ...vp,
                    x: roundedX,
                    y: roundedY,
                },
            },
        };
        paint();
        onViewportPreview?.(current.scene.viewport);
    };

    const onUp = () =>
    {
        globalThis.window?.removeEventListener(events.pointerMove, onMove);
        globalThis.window?.removeEventListener(events.pointerUp, onUp);
        if (!dragOrigin)
        {
            return;
        }
        const finalX = dragOrigin.lastX ?? dragOrigin.baseX;
        const finalY = dragOrigin.lastY ?? dragOrigin.baseY;
        const moved = finalX !== dragOrigin.baseX || finalY !== dragOrigin.baseY;
        dragOrigin = null;
        if (moved)
        {
            onViewportCommit?.(finalX, finalY);
        }
    };

    canvas.addEventListener(events.pointerMove, (event) =>
    {
        if (dragOrigin)
        {
            return;
        }
        const rect = canvas.getBoundingClientRect();
        pointerNorm = {
            x: ((event.clientX - rect.left) / (rect.width || cfg.width)) * cfg.half - 1,
            y: ((event.clientY - rect.top) / (rect.height || cfg.height)) * cfg.half - 1,
        };
        if (!rafId)
        {
            paint();
        }
    });

    canvas.addEventListener(events.pointerDown, (event) =>
    {
        if (!current?.scene)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        dragOrigin = {
            startX: event.clientX,
            startY: event.clientY,
            baseX: current.scene.viewport.x,
            baseY: current.scene.viewport.y,
        };
        globalThis.window?.addEventListener(events.pointerMove, onMove);
        globalThis.window?.addEventListener(events.pointerUp, onUp);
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
