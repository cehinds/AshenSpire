// Fits the game to the Playtest pane: it is drawn at its own design size and scaled evenly,
// centred in the pane, so no screen is ever cut off.
import fitConfig from './playFit.json' with { type: 'json' };

const NO_SPACE = 0;

function clamp(value, lowest, highest)
{
    return Math.min(Math.max(value, lowest), highest);
}

/** The preset's design size, or the default preset's for a name the config lacks. */
export function PresetSize(presetName, config = fitConfig)
{
    return config.presets[presetName] || config.presets[config.defaultPreset];
}

/**
 * Where the game goes in a pane: { scale, left, top, width, height }. A pane with no room gives
 * null; the scale stays within the config's limits, centring the game in the room left over.
 */
export function FitPlacement(pane, design, config = fitConfig)
{
    if (pane.width <= NO_SPACE || pane.height <= NO_SPACE)
    {
        return null;
    }
    const widthScale = pane.width / design.width;
    const heightScale = pane.height / design.height;
    const scale = clamp(Math.min(widthScale, heightScale), config.minScale, config.maxScale);
    return {
        scale,
        left: Math.max(NO_SPACE, (pane.width - design.width * scale) / 2),
        top: Math.max(NO_SPACE, (pane.height - design.height * scale) / 2),
        width: design.width,
        height: design.height,
    };
}
