// Sizes a textarea to its text: from the least rows to the most rows, then it scrolls.
import { ObserveLayout } from '../../kit/coalescedRender.js';
import kit from '../config/kit.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';
import { Pixels } from './el.js';

const {
    borderKeys: BORDER_KEYS,
    heightAuto: AUTO_HEIGHT,
    noObserver: NO_OBSERVER,
    paddingKeys: PADDING_KEYS,
} = kit.autosize;

function pixelValue(text)
{
    return Number.parseFloat(text) || 0;
}

function lineHeightOf(style)
{
    const lineHeight = pixelValue(style.lineHeight);
    return lineHeight || pixelValue(style.fontSize);
}

function sumOf(style, keys)
{
    return keys.reduce((total, key) => total + pixelValue(style[key]), 0);
}

/** Sets the textarea's height to fit its lines, clamped to `minRows`..`maxRows`. */
export function FitTextareaHeight(area, { minRows, maxRows })
{
    if (!area.isConnected)
    {
        return;
    }
    const style = getComputedStyle(area);
    const lineHeight = lineHeightOf(style);
    const borders = sumOf(style, BORDER_KEYS);
    const chrome = sumOf(style, PADDING_KEYS) + borders;
    area.style.height = AUTO_HEIGHT;
    const wanted = Math.max(area.scrollHeight + borders, lineHeight * minRows + chrome);
    area.style.height = Pixels(Math.min(wanted, lineHeight * maxRows + chrome));
}

/** Keeps the textarea fitted as its text, or the width that wraps it, changes. */
export function AutosizeTextarea(area, limits)
{
    const fit = () => FitTextareaHeight(area, limits);
    area.addEventListener(DomEvent.Input, fit);
    requestAnimationFrame(fit);
    if (typeof ResizeObserver === NO_OBSERVER)
    {
        return;
    }
    let lastWidth = 0;
    ObserveLayout(area, () =>
    {
        if (area.clientWidth === lastWidth)
        {
            return;
        }
        lastWidth = area.clientWidth;
        fit();
    });
}
