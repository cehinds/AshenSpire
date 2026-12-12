// The snap setting shared by every hand handle on a card face (marks, text box, text parts).
import config from './snapGrid.json' with { type: 'json' };

const listeners = new Set();
let settings = {
    enabled: config.enabled,
    gridCqw: config.gridCqw,
    thresholdCqw: config.thresholdCqw,
    showGrid: config.showGrid,
};

function rounded(value)
{
    return Math.round(value * config.decimals) / config.decimals;
}

/** The snap settings now in force. */
export function SnapSettings()
{
    return { ...settings };
}

/** Changes some snap settings and tells every listener. */
export function SetSnapSettings(changes)
{
    const next = { ...settings, ...changes };
    next.gridCqw = Math.max(config.minGridCqw, Number(next.gridCqw) || config.gridCqw);
    settings = next;
    listeners.forEach((handler) => handler(SnapSettings()));
}

/** Calls the handler after every change; returns a function that stops it. */
export function OnSnapChange(handler)
{
    listeners.add(handler);
    return () => listeners.delete(handler);
}

/** The value pulled to a guide or grid line only when within the threshold, else left free. */
export function SnapToGrid(value, guides = [], snapOff = false)
{
    if (snapOff || !settings.enabled)
    {
        return rounded(value);
    }
    const near = guides.find((guide) => Math.abs(guide - value) <= settings.thresholdCqw);
    if (near !== undefined)
    {
        return rounded(near);
    }
    const line = Math.round(value / settings.gridCqw) * settings.gridCqw;
    return Math.abs(line - value) <= settings.thresholdCqw
        ? rounded(line)
        : rounded(value);
}
