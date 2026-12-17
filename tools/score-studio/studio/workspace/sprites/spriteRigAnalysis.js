// Alpha-bounds & foot-centroid scanner, pose/padding anomaly detector, and stock-vs-live JSON
// diff builder for Score Studio Sprite Studio V2. Every threshold and string comes from JSON.
import config from './spriteStudioConfig.json' with { type: 'json' };
import { DomTag } from '../../kit/dom.js';

const {
    analysis,
    diff: diffCfg,
    limits,
    stage: stageCfg,
    separators,
    strings,
} = config;

const ZERO = config.defaults.anchorX;
const ONE = config.defaults.combatScale;

/**
 * Scans an HTMLImageElement on an offscreen <canvas> to measure tight opaque alpha bounds,
 * bottom transparent padding, and horizontal foot centroid (bottom 10% of opaque rows).
 * Returns null gracefully when running headless or when canvas pixels cannot be read.
 */
export function MeasureImageAlphaBounds(img)
{
    if (!img || !img.naturalWidth || !img.naturalHeight || !globalThis.document?.createElement)
    {
        return null;
    }
    try
    {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const canvas = globalThis.document.createElement(DomTag.Canvas);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext(stageCfg.twoD);
        if (!ctx)
        {
            return null;
        }
        ctx.drawImage(img, ZERO, ZERO, w, h);
        const pixels = ctx.getImageData(ZERO, ZERO, w, h).data;
        let top = h;
        let bottom = -ONE;
        let left = w;
        let right = -ONE;
        for (let y = ZERO; y < h; y += ONE)
        {
            for (let x = ZERO; x < w; x += ONE)
            {
                const alpha = pixels[(y * w + x) * analysis.rgbaStride + analysis.alphaChannelOffset];
                if (alpha >= analysis.alphaThreshold)
                {
                    if (y < top)
                    {
                        top = y;
                    }
                    if (y > bottom)
                    {
                        bottom = y;
                    }
                    if (x < left)
                    {
                        left = x;
                    }
                    if (x > right)
                    {
                        right = x;
                    }
                }
            }
        }
        if (bottom < top)
        {
            return null;
        }
        const opaqueHeight = bottom - top + ONE;
        const opaqueWidth = right - left + ONE;
        const footBandStart = Math.max(top, Math.floor(bottom - opaqueHeight * analysis.footBandFraction));
        let footSumX = ZERO;
        let footCount = ZERO;
        for (let y = footBandStart; y <= bottom; y += ONE)
        {
            for (let x = left; x <= right; x += ONE)
            {
                const alpha = pixels[(y * w + x) * analysis.rgbaStride + analysis.alphaChannelOffset];
                if (alpha >= analysis.alphaThreshold)
                {
                    footSumX += x;
                    footCount += ONE;
                }
            }
        }
        const footCentroidX = footCount > ZERO
            ? footSumX / footCount
            : (left + right) / analysis.halfDivisor;
        return {
            width: w,
            height: h,
            top,
            bottom,
            left,
            right,
            opaqueHeight,
            opaqueWidth,
            bottomPaddingPx: Math.max(ZERO, h - ONE - bottom),
            footCentroidX,
            fillRatio: opaqueHeight / h,
        };
    }
    catch
    {
        return null;
    }
}

/**
 * Analyzes a frame's alpha bounds against the character's Standing Idle bounds and poseScale,
 * returning anomaly flags plus exact auto-grounding and foot-centering offsets in stage pixels.
 */
export function AnalyzeFrameAnomalies(frameBounds, idleBounds, poseScale = ONE)
{
    const anomalies = [];
    if (!frameBounds || !frameBounds.height)
    {
        return {
            anomalies,
            autoGroundOffsetY: ZERO,
            autoCenterOffsetX: ZERO,
            headRatio: ONE,
        };
    }
    const safePose = Number.isFinite(poseScale) && poseScale > ZERO
        ? poseScale
        : ONE;
    const stageFactor = (stageCfg.baseHeight * safePose) / frameBounds.height;
    const autoGroundOffsetY = Math.round(frameBounds.bottomPaddingPx * stageFactor);
    const centerDelta = (frameBounds.width / analysis.halfDivisor) - frameBounds.footCentroidX;
    const autoCenterOffsetX = Math.round(centerDelta * stageFactor);
    if (autoGroundOffsetY >= analysis.floatingFeetPx)
    {
        anomalies.push({
            kind: analysis.anomalyKinds.floatingFeet,
            px: autoGroundOffsetY,
        });
    }
    let headRatio = ONE;
    if (idleBounds?.fillRatio > ZERO)
    {
        const effectiveRatio = (frameBounds.fillRatio * safePose) / idleBounds.fillRatio;
        headRatio = Number(effectiveRatio.toFixed(limits.scaleDecimals));
        if (effectiveRatio >= analysis.zoomAnomalyRatio)
        {
            anomalies.push({
                kind: analysis.anomalyKinds.zoomedCrop,
                ratio: headRatio,
            });
        }
        else if (effectiveRatio <= analysis.shrinkAnomalyRatio)
        {
            anomalies.push({
                kind: analysis.anomalyKinds.undersized,
                ratio: headRatio,
            });
        }
    }
    return {
        anomalies,
        autoGroundOffsetY,
        autoCenterOffsetX,
        headRatio,
    };
}

/**
 * Compares stock vs. live spriteRigOverrides tables at key granularity, producing readable diff
 * rows for the clickable Unsaved Diff modal.
 */
export function BuildSpriteRigDiff(stockTable, liveTable)
{
    const rows = [];
    const compareMap = (section, stockMap, liveMap) =>
    {
        const keys = new Set([
            ...Object.keys(stockMap ?? {}),
            ...Object.keys(liveMap ?? {}),
        ]);
        for (const key of [...keys].sort())
        {
            const a = stockMap?.[key];
            const b = liveMap?.[key];
            const aText = a ? JSON.stringify(a) : strings.empty;
            const bText = b ? JSON.stringify(b) : strings.empty;
            if (aText === bText)
            {
                continue;
            }
            const kind = !a
                ? diffCfg.added
                : (!b ? diffCfg.removed : diffCfg.changed);
            rows.push({
                kind,
                path: [section, key].join(separators.dot),
                before: aText,
                after: bText,
            });
        }
    };
    compareMap(config.strings.classScope || config.attributes.groupId, stockTable?.classes, liveTable?.classes);
    compareMap(config.strings.actorScope || config.attributes.spriteFile, stockTable?.actors, liveTable?.actors);
    return rows.slice(ZERO, diffCfg.maxLines);
}
