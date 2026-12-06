// Word wrap preference and visual line-height measurement so gutter numbers and diff bands stay
// aligned with soft-wrapped lines in the Code editor textarea.
import config from './codeWrap.json' with { type: 'json' };
import { El } from '../kit/el.js';

const {
    storageKey,
    storedOff,
    storedOn,
    defaultOn,
    mirrorClass,
    mirrorSelector,
    tagDiv,
    empty,
    emptyLineGlyph,
    lineBreak,
    unitPx,
    zero,
    one,
    maxMeasuredLines,
    avgCharRatio,
    fallbackFontPx,
} = config;

/** Reads the persisted word-wrap setting (defaults to on when unset or storage is blocked). */
export function LoadCodeWrap()
{
    try
    {
        const raw = globalThis.localStorage?.getItem(storageKey);
        if (raw === storedOff)
        {
            return false;
        }
        if (raw === storedOn)
        {
            return true;
        }
    }
    catch
    {
        return defaultOn;
    }
    return defaultOn;
}

/** Saves the word-wrap preference in localStorage; ignores storage errors. */
export function SaveCodeWrap(enabled)
{
    try
    {
        globalThis.localStorage?.setItem(storageKey, enabled ? storedOn : storedOff);
    }
    catch
    {
        return;
    }
}

function fixedMetrics(lineCount, lineHeight)
{
    const heights = new Array(lineCount);
    const tops = new Array(lineCount);
    for (let index = zero; index < lineCount; index += one)
    {
        heights[index] = lineHeight;
        tops[index] = index * lineHeight;
    }
    return {
        heights,
        tops,
        totalHeight: lineCount * lineHeight,
    };
}

function estimatedMetrics(lines, contentWidth, fontPx, lineHeight)
{
    const charsPerRow = Math.max(one, Math.floor(contentWidth / (fontPx * avgCharRatio)));
    const heights = new Array(lines.length);
    const tops = new Array(lines.length);
    let cursor = zero;
    for (let index = zero; index < lines.length; index += one)
    {
        const rows = Math.max(one, Math.ceil(lines[index].length / charsPerRow));
        const height = rows * lineHeight;
        heights[index] = height;
        tops[index] = cursor;
        cursor += height;
    }
    return {
        heights,
        tops,
        totalHeight: cursor,
    };
}

function ensureMirror(area)
{
    const host = area.parentElement;
    if (!host)
    {
        return null;
    }
    let mirror = host.querySelector(mirrorSelector);
    if (!mirror)
    {
        mirror = El(tagDiv, mirrorClass);
        host.append(mirror);
    }
    return mirror;
}

function contentWidthOf(area, style)
{
    const padLeft = parseFloat(style.paddingLeft) || zero;
    const padRight = parseFloat(style.paddingRight) || zero;
    return Math.max(zero, area.clientWidth - padLeft - padRight);
}

function measureWithMirror(area, lines, lineHeight, style, contentWidth)
{
    const mirror = ensureMirror(area);
    if (!mirror)
    {
        return fixedMetrics(lines.length, lineHeight);
    }
    mirror.style.width = `${contentWidth}${unitPx}`;
    mirror.style.font = style.font;
    mirror.style.fontSize = style.fontSize;
    mirror.style.fontFamily = style.fontFamily;
    mirror.style.lineHeight = `${lineHeight}${unitPx}`;
    const rows = lines.map((line) => El(tagDiv, empty, line.length ? line : emptyLineGlyph));
    mirror.replaceChildren(...rows);
    const heights = new Array(lines.length);
    const tops = new Array(lines.length);
    let cursor = zero;
    for (let index = zero; index < rows.length; index += one)
    {
        const measured = rows[index].offsetHeight;
        const height = measured > lineHeight ? measured : lineHeight;
        heights[index] = height;
        tops[index] = cursor;
        cursor += height;
    }
    mirror.replaceChildren();
    return {
        heights,
        tops,
        totalHeight: cursor,
    };
}

/**
 * Computes per-line visual heights and cumulative top offsets for `text` inside `area`.
 * Uses fixed line heights when wrap is off or the editor has no laid-out width.
 */
export function MeasureWrappedLines(area, text, lineHeight, wrapOn)
{
    const lines = text.split(lineBreak);
    if (!wrapOn || !area || !area.clientWidth)
    {
        return fixedMetrics(lines.length, lineHeight);
    }
    const style = getComputedStyle(area);
    const contentWidth = contentWidthOf(area, style);
    if (contentWidth <= zero)
    {
        return fixedMetrics(lines.length, lineHeight);
    }
    if (lines.length > maxMeasuredLines)
    {
        const fontPx = parseFloat(style.fontSize) || fallbackFontPx;
        return estimatedMetrics(lines, contentWidth, fontPx, lineHeight);
    }
    return measureWithMirror(area, lines, lineHeight, style, contentWidth);
}

/** Visual top offset (px) for 1-based `lineNumber`, using wrapped `metrics` when present. */
export function LineTopOffset(metrics, lineNumber)
{
    const index = lineNumber - one;
    if (metrics.tops && index >= zero && index < metrics.tops.length)
    {
        return metrics.tops[index];
    }
    return Math.max(zero, index) * metrics.lineHeight;
}

/** Visual height (px) for 1-based `lineNumber`, using wrapped `metrics` when present. */
export function LineHeightAt(metrics, lineNumber)
{
    const index = lineNumber - one;
    if (metrics.heights && index >= zero && index < metrics.heights.length)
    {
        return metrics.heights[index];
    }
    return metrics.lineHeight;
}
