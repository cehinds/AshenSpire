// Grounded <canvas> animation stage for the Character Inspector: renders active sprite frames
// with floor anchor line, horizontal lunge travel, spriteScale, artFaces flip, and contact flash.
import config from './characterConfig.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { DomEvent, DomTag } from '../../kit/dom.js';

const {
    classes,
    events,
    canvasStage,
    strings,
} = config;
const imageCache = new Map();

function loadImage(src, onReady)
{
    if (!src)
    {
        return null;
    }
    const existing = imageCache.get(src);
    if (existing)
    {
        return existing.loaded
            ? existing.img
            : null;
    }
    const img = new Image();
    const record = {
        img,
        loaded: false,
        failed: false,
    };
    imageCache.set(src, record);
    img.addEventListener(events.load, () =>
    {
        record.loaded = true;
        onReady();
    });
    img.addEventListener(DomEvent.Error, () =>
    {
        record.failed = true;
        onReady();
    });
    img.src = src;
    return null;
}

function drawFloor(ctx, floorY)
{
    ctx.save();
    ctx.strokeStyle = canvasStage.floorColor;
    ctx.lineWidth = canvasStage.lineWidth;
    ctx.beginPath();
    ctx.moveTo(canvasStage.padding, floorY);
    ctx.lineTo(canvasStage.width - canvasStage.padding, floorY);
    ctx.stroke();
    ctx.restore();
}

function drawContactRing(ctx, centerX, centerY)
{
    ctx.save();
    ctx.fillStyle = canvasStage.contactGlow;
    ctx.strokeStyle = canvasStage.contactColor;
    ctx.lineWidth = canvasStage.contactLineWidth;
    ctx.beginPath();
    ctx.arc(centerX, centerY, canvasStage.contactRingRadius, 0, Math.PI * canvasStage.twoPiMultiplier);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

function drawSpriteImage(ctx, img, placement)
{
    const maxW = canvasStage.width - canvasStage.padding * canvasStage.halfDivisor;
    const maxH = placement.floorY - canvasStage.padding;
    const fit = Math.min(maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
    const drawW = img.naturalWidth * fit * placement.scale;
    const drawH = img.naturalHeight * fit * placement.scale;
    ctx.save();
    ctx.translate(placement.centerX, placement.floorY);
    if (placement.facingLeft)
    {
        ctx.scale(-1, 1);
    }
    ctx.drawImage(img, -drawW / canvasStage.halfDivisor, -drawH, drawW, drawH);
    ctx.restore();
}

function drawPlaceholder(ctx, centerX, floorY, labelText)
{
    ctx.save();
    ctx.fillStyle = canvasStage.placeholderColor;
    ctx.font = canvasStage.font;
    ctx.textAlign = canvasStage.textAlignCenter;
    ctx.textBaseline = canvasStage.textBaselineMiddle;
    ctx.fillText(labelText, centerX, floorY / canvasStage.halfDivisor);
    ctx.restore();
}

/** Creates a grounded <canvas> animation stage that renders frames with lunge, flip, and flash. */
export function CreateAnimationCanvasStage()
{
    const canvas = El(DomTag.Canvas, classes.stageCanvas);
    canvas.width = canvasStage.width;
    canvas.height = canvasStage.height;
    let lastState = null;

    const render = (frameState) =>
    {
        lastState = frameState;
        const ctx = canvas.getContext?.(canvasStage.twoD);
        if (!ctx)
        {
            return;
        }
        ctx.clearRect(0, 0, canvasStage.width, canvasStage.height);
        const floorY = Math.min(
            canvasStage.height - canvasStage.padding,
            Math.max(canvasStage.padding, canvasStage.height - canvasStage.floorOffset + (frameState.footAnchor || 0)),
        );
        drawFloor(ctx, floorY);
        const shiftX = (Number(frameState.travel) || 0) * canvasStage.travelScale;
        const centerX = canvasStage.width / canvasStage.halfDivisor + shiftX;
        if (frameState.isContact)
        {
            drawContactRing(ctx, centerX, floorY / canvasStage.halfDivisor);
        }
        const img = loadImage(frameState.src, () =>
        {
            if (lastState && canvas.isConnected)
            {
                render(lastState);
            }
        });
        if (img && img.naturalWidth > 0)
        {
            drawSpriteImage(ctx, img, {
                centerX,
                floorY,
                scale: Number(frameState.scale) || 1,
                facingLeft: Boolean(frameState.facingLeft),
            });
            return;
        }
        drawPlaceholder(ctx, centerX, floorY, frameState.fallbackLabel || strings.empty);
    };

    return {
        canvas,
        render,
    };
}
