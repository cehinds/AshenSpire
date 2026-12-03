// The dock kit's pure parts: which drop zone a pointer is over, the ghost rectangle of a zone,
// size clamping, what a splitter drag means, and reading a stored layout. No DOM, no listeners.
import dockConfig from './dockablePane.json' with { type: 'json' };

const NO_SIZE = 0;

function atLeast(fraction, minimum)
{
    return minimum === undefined || fraction >= minimum;
}

function atMost(fraction, maximum)
{
    return maximum === undefined || fraction <= maximum;
}

function zoneMatches(fractions, when)
{
    if (!when)
    {
        return true;
    }
    return atLeast(fractions.x, when.minX)
        && atMost(fractions.x, when.maxX)
        && atLeast(fractions.y, when.minY)
        && atMost(fractions.y, when.maxY);
}

function pointerFractions(point, workspace)
{
    return {
        x: (point.x - workspace.left) / workspace.width,
        y: (point.y - workspace.top) / workspace.height,
    };
}

function catchAllZone(config)
{
    return config.zones.find(zone => !zone.when) || config.zones[config.zones.length - 1];
}

/** The id of the drop zone under `point`, for a workspace rect { left, top, width, height }. */
export function HitTestZone(
    point,
    workspace,
    config = dockConfig,
)
{
    if (!(workspace.width > NO_SIZE) || !(workspace.height > NO_SIZE))
    {
        return catchAllZone(config).id;
    }
    const fractions = pointerFractions(point, workspace);
    const match = config.zones.find(zone => zoneMatches(fractions, zone.when));
    return (match || catchAllZone(config)).id;
}

/** The ghost rectangle of a zone in page pixels, or null for an unknown zone. */
export function ZoneGhostRect(
    zoneId,
    workspace,
    config = dockConfig,
)
{
    const zone = config.zones.find(entry => entry.id === zoneId);
    if (!zone)
    {
        return null;
    }
    return {
        left: workspace.left + (zone.ghost.left * workspace.width),
        top: workspace.top + (zone.ghost.top * workspace.height),
        width: zone.ghost.width * workspace.width,
        height: zone.ghost.height * workspace.height,
    };
}

/** The bounds ({ unit, default, min, max }) of a size key, or null. */
export function SizeBounds(
    sizeKey,
    config = dockConfig,
)
{
    return config.sizes[sizeKey] || null;
}

/** `value` held inside the bounds; a value that is not a number becomes the default. */
export function ClampSize(
    value,
    bounds,
)
{
    if (!Number.isFinite(value))
    {
        return bounds.default;
    }
    return Math.min(
        bounds.max,
        Math.max(
            bounds.min,
            value,
        ),
    );
}

/** The size a splitter drag sets in `mode`, from the pointer and the rect it is measured in. */
export function SizeFromPointer(
    mode,
    pointer,
    rect,
    config = dockConfig,
)
{
    const axisConfig = config.splitterAxis[mode];
    const bounds = config.sizes[mode];
    if (!axisConfig || !bounds)
    {
        return null;
    }
    const distance = axisConfig.sign * (pointer[axisConfig.axis] - rect[axisConfig.edge]);
    const size = bounds.unit === config.fractionUnit
        ? distance / rect[axisConfig.extent]
        : distance;
    return ClampSize(
        size,
        bounds,
    );
}

/** The layout a fresh browser starts with. */
export function DefaultLayout(config = dockConfig)
{
    const keys = config.layoutKeys;
    const sizes = {};
    for (const [sizeKey, bounds] of Object.entries(config.sizes))
    {
        sizes[sizeKey] = bounds.default;
    }
    return {
        [keys.mode]: config.defaultMode,
        [keys.lastDocked]: config.defaultMode,
        [keys.sizes]: sizes,
    };
}

function normalizedSizes(rawSizes, config)
{
    const sizes = {};
    for (const [sizeKey, bounds] of Object.entries(config.sizes))
    {
        sizes[sizeKey] = ClampSize(
            rawSizes?.[sizeKey],
            bounds,
        );
    }
    return sizes;
}

function knownMode(mode, config, fallback)
{
    return config.modes.includes(mode)
        ? mode
        : fallback;
}

/** A stored layout object made safe: known modes, every size clamped. */
export function NormalizeLayout(
    raw,
    config = dockConfig,
)
{
    const keys = config.layoutKeys;
    const mode = knownMode(
        raw?.[keys.mode],
        config,
        config.defaultMode,
    );
    const lastDocked = knownMode(
        raw?.[keys.lastDocked],
        config,
        config.fallbackDockedMode,
    );
    return {
        [keys.mode]: mode,
        [keys.lastDocked]: lastDocked === config.floatingMode
            ? config.fallbackDockedMode
            : lastDocked,
        [keys.sizes]: normalizedSizes(
            raw?.[keys.sizes],
            config,
        ),
    };
}

/** A stored layout from its JSON text; anything unreadable gives the default layout. */
export function ParseLayout(
    text,
    config = dockConfig,
)
{
    try
    {
        return NormalizeLayout(
            JSON.parse(text),
            config,
        );
    }
    catch
    {
        return DefaultLayout(config);
    }
}
