// Unity-style interactive <canvas> Combat Rig Stage: draws floor grid, shadow, optional Idle
// Reference Silhouette, Onion-Skin previous frame, active sprite scaled by combatScale, Landmark
// Bounds, and a draggable Foot-Anchor crosshair gizmo that updates anchorX / anchorY live.
import { COMBAT_BODY_LANDMARKS } from '../../../../../src/content/combatBodyLandmarks.js';
import { El } from '../kit/el.js';
import config from './spriteStudioConfig.json' with { type: 'json' };

const {
    tags,
    classes,
    events,
    stage: cfg,
    limits,
    strings,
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

function drawGridAndFloor(ctx, layers)
{
    const grad = ctx.createLinearGradient(0, 0, 0, cfg.height);
    grad.addColorStop(0, cfg.bgTop);
    grad.addColorStop(1, cfg.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cfg.width, cfg.height);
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
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cfg.height);
        ctx.stroke();
    }
    for (let y = cfg.gridSpacing; y < cfg.height; y += cfg.gridSpacing)
    {
        ctx.beginPath();
        ctx.moveTo(0, y);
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

function drawSpriteLayer(ctx, entry, cx, floorY, scale, alpha)
{
    if (!entry?.loaded || !entry.img.naturalWidth)
    {
        return null;
    }
    const maxH = cfg.baseHeight * scale;
    const ratio = entry.img.naturalWidth / entry.img.naturalHeight;
    const drawH = maxH;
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

function drawLandmarkBox(ctx, rect, file)
{
    const lm = file
        ? COMBAT_BODY_LANDMARKS[file]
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
    ctx.strokeRect(rect.x, headY, rect.w, Math.max(1, feetY - headY));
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
    ctx.arc(x, y, r, 0, Math.PI * cfg.twoPi);
    ctx.moveTo(x - r - cfg.half, y);
    ctx.lineTo(x + r + cfg.half, y);
    ctx.moveTo(x, y - r - cfg.half);
    ctx.lineTo(x, y + r + cfg.half);
    ctx.stroke();
    ctx.restore();
}

/** Creates the interactive Sprite Studio <canvas> stage with draggable base-anchor gizmo. */
export function CreateSpriteStudioCanvas({
    onAnchorDrag,
    onAnchorPreview,
    missingLabel,
})
{
    const canvas = El(tags.canvas, classes.stageCanvas);
    canvas.width = cfg.width;
    canvas.height = cfg.height;
    const ctx = canvas.getContext(cfg.twoD);
    let current = null;
    let dragOrigin = null;

    function paint()
    {
        if (!ctx || !current)
        {
            return;
        }
        const {
            rig,
            frame,
            prevFrame,
            idleFile,
            layers,
        } = current;
        const anchorX = Number(rig.anchorX) || 0;
        const anchorY = Number(rig.anchorY) || 0;
        const frameScale = Number(frame?.scale) || 1;
        const totalScale = (Number(rig.combatScale) || 1) * frameScale;
        const cx = cfg.width / cfg.half + anchorX + (Number(frame?.offsetX) || 0);
        const fy = cfg.floorY + anchorY + (Number(frame?.offsetY) || 0);
        drawGridAndFloor(ctx, layers);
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
                0,
                0,
                Math.PI * cfg.twoPi,
            );
            ctx.fill();
            ctx.restore();
        }
        if (layers.silhouette && idleFile)
        {
            const idleEntry = loadImage(idleFile, paint);
            drawSpriteLayer(ctx, idleEntry, cfg.width / cfg.half, cfg.floorY, 1, cfg.silhouetteAlpha);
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
            bodyRect = drawSpriteLayer(ctx, mainEntry, cx, fy, totalScale, 1);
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
        if (frame?.isContact)
        {
            ctx.save();
            ctx.strokeStyle = cfg.contactColor;
            ctx.lineWidth = cfg.gizmoLineWidth;
            ctx.strokeRect(cfg.half, cfg.half, cfg.width - cfg.half * cfg.half, cfg.height - cfg.half * cfg.half);
            ctx.restore();
        }
        if (layers.landmarks && bodyRect)
        {
            drawLandmarkBox(ctx, bodyRect, frame?.file);
        }
        drawCrosshair(ctx, cfg.width / cfg.half + anchorX, cfg.floorY + anchorY, Boolean(dragOrigin));
    }

    const onMove = (event) =>
    {
        if (!dragOrigin || !current)
        {
            return;
        }
        const dx = Math.round((event.clientX - dragOrigin.startX) * dragOrigin.scaleX);
        const dy = Math.round((event.clientY - dragOrigin.startY) * dragOrigin.scaleY);
        const nextX = Math.max(limits.minAnchor, Math.min(limits.maxAnchor, dragOrigin.baseX + dx));
        const nextY = Math.max(limits.minAnchor, Math.min(limits.maxAnchor, dragOrigin.baseY + dy));
        dragOrigin.lastX = nextX;
        dragOrigin.lastY = nextY;
        current = {
            ...current,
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
        paint();
        if (moved)
        {
            onAnchorDrag?.(finalX, finalY);
        }
    };
    canvas.addEventListener(events.pointerDown, (event) =>
    {
        if (!current)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const rect = canvas.getBoundingClientRect();
        const scaleX = cfg.width / (rect.width || cfg.width);
        const scaleY = cfg.height / (rect.height || cfg.height);
        dragOrigin = {
            startX: event.clientX,
            startY: event.clientY,
            scaleX,
            scaleY,
            baseX: Number(current.rig.anchorX) || 0,
            baseY: Number(current.rig.anchorY) || 0,
        };
        globalThis.window?.addEventListener(events.pointerMove, onMove);
        globalThis.window?.addEventListener(events.pointerUp, onUp);
        paint();
    });

    return {
        node: canvas,
        render(next)
        {
            current = next;
            paint();
        },
    };
}
