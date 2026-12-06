// Keeps the Playtest game scaled to its pane: it measures the stage and places the scaler.
import fitConfig from './playFit.json' with { type: 'json' };
import { FitPlacement, PresetSize } from './playFit.js';

const PIXELS = 'px';
const stageSelector = `.${fitConfig.stageClass}`;
const scalerSelector = `.${fitConfig.scalerClass}`;
let presetName = fitConfig.defaultPreset;

function placeScaler(stage)
{
    const scaler = stage.querySelector(scalerSelector);
    // Layout size, not the on-screen rect, so Studio's view zoom isn't applied twice.
    const bounds = {
        width: stage.clientWidth,
        height: stage.clientHeight,
    };
    const placement = FitPlacement(bounds, PresetSize(presetName));
    if (!scaler || !placement)
    {
        return;
    }
    scaler.style.width = placement.width + PIXELS;
    scaler.style.height = placement.height + PIXELS;
    scaler.style.left = placement.left + PIXELS;
    scaler.style.top = placement.top + PIXELS;
    scaler.style.setProperty(fitConfig.scaleProperty, String(placement.scale));
    scaler.classList.add(fitConfig.fittedClass);
}

/** Places the game in every Playtest stage on the page. */
export function ApplyPlayFit()
{
    document.querySelectorAll(stageSelector).forEach(placeScaler);
}

/** Switches the design size to a preset (desktop or mobile) and refits. */
export function SetPlayPreset(name)
{
    presetName = name;
    ApplyPlayFit();
}

/** Refits whenever a stage changes size. */
export function WirePlayFit()
{
    const observer = new ResizeObserver((entries) => entries.forEach((entry) =>
    {
        placeScaler(entry.target);
    }));
    document.querySelectorAll(stageSelector).forEach((stage) => observer.observe(stage));
    ApplyPlayFit();
}
