// Runtime registry for Unity-style combat backdrop overrides: viewport crop/zoom, fixed vs.
// parallax vs. seamless looping oversized layers, rear/foreground stack routing, deterministic
// Act/Seat/Region/Node-Tag selection rules + weighted odds analysis, pre-save validation, and
// instant live Studio Playtest visual refresh. Every default, bound, and string comes from JSON.
import { combatBackdropOverrides as stockOverrides } from '../content/generated/combatBackdropOverrides.js';
import { backdropRules as rules } from '../content/generated/backdropRules.js';

export const LIVE_BACKDROP_STORAGE_KEY = rules.storageKey;
export const BACKDROP_VISUAL_REFRESH_EVENT = rules.visualRefreshEvent;

const {
    defaults,
    bounds,
    roles,
    stacks,
    motionModes,
    hash,
    validation,
    types,
    strings,
} = rules;

const ZERO = defaults.x;
const ONE = defaults.width;

let liveOverlay = null;
let revision = ZERO;

function dispatchVisualRefresh()
{
    try
    {
        if (typeof globalThis.window?.dispatchEvent === types.function
            && typeof globalThis.CustomEvent === types.function)
        {
            globalThis.window.dispatchEvent(new globalThis.CustomEvent(BACKDROP_VISUAL_REFRESH_EVENT));
        }
    }
    catch
    {
        // Ignore in non-DOM Node test environments.
    }
}

function readSessionOverlay()
{
    try
    {
        if (typeof window === types.undefined || !window.sessionStorage)
        {
            return null;
        }
        const search = String(window.location?.search || strings.empty);
        if (!search.includes(rules.debugQueryFlag))
        {
            return null;
        }
        const raw = window.sessionStorage.getItem(LIVE_BACKDROP_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    }
    catch
    {
        return null;
    }
}

function clamp(value, min, max, fallback)
{
    const n = Number(value);
    if (!Number.isFinite(n))
    {
        return fallback;
    }
    return Math.min(max, Math.max(min, n));
}

function presentationHash(text)
{
    let value = hash.offsetBasis;
    for (const char of String(text ?? strings.empty))
    {
        value = Math.imul(value ^ char.charCodeAt(ZERO), hash.prime) >>> ZERO;
    }
    return value;
}

function activeTable()
{
    if (liveOverlay && typeof liveOverlay === types.object)
    {
        return liveOverlay;
    }
    const session = readSessionOverlay();
    if (session && typeof session === types.object)
    {
        liveOverlay = session;
        return liveOverlay;
    }
    return stockOverrides;
}

/** Monotonic counter bumped on every live Studio backdrop hot-patch. */
export function BackdropOverrideRevision()
{
    return revision;
}

/** Installs an in-memory live Studio backdrop override table (from postMessage or tests). */
export function SetLiveBackdropOverrides(nextOverrides)
{
    liveOverlay = nextOverrides && typeof nextOverrides === types.object
        ? structuredClone(nextOverrides)
        : null;
    revision += ONE;
    dispatchVisualRefresh();
}

/** Clears live in-memory Studio backdrop overrides, restoring committed JSON. */
export function ResetLiveBackdropOverrides()
{
    liveOverlay = null;
    revision += ONE;
    dispatchVisualRefresh();
}

/** Returns the active backdrop override table (live overlay if set, else stock JSON). */
export function ActiveBackdropOverrides()
{
    return activeTable();
}

/** Normalizes a scene's viewport crop & camera framing object. */
export function NormalizeBackdropViewport(viewport)
{
    const raw = viewport && typeof viewport === types.object ? viewport : {};
    const width = clamp(raw.width, bounds.minViewportFrac, bounds.maxViewportFrac, defaults.width);
    const height = clamp(raw.height, bounds.minViewportFrac, bounds.maxViewportFrac, defaults.height);
    return {
        x: clamp(raw.x, ZERO, Math.max(ZERO, ONE - width), defaults.x),
        y: clamp(raw.y, ZERO, Math.max(ZERO, ONE - height), defaults.y),
        width,
        height,
        floorPercent: clamp(raw.floorPercent, bounds.minFloorPct, bounds.maxFloorPct, defaults.floorPercent),
        zoom: clamp(raw.zoom, bounds.minZoom, bounds.maxZoom, defaults.zoom),
    };
}

/** Normalizes a single layer's motion mode, stack band, and transform properties. */
export function NormalizeBackdropLayer(layer, index = ZERO)
{
    const raw = layer && typeof layer === types.object ? layer : {};
    const role = raw.role || defaults.role;
    const isEffectRole = role === roles.filter || role === roles.particles;
    const stack = raw.stack === stacks.foreground || (raw.stack !== stacks.rear && isEffectRole)
        ? stacks.foreground
        : stacks.rear;
    const validModes = [motionModes.fixed, motionModes.parallax, motionModes.loop];
    const motionMode = validModes.includes(raw.motionMode)
        ? raw.motionMode
        : (role === roles.particles ? motionModes.loop : defaults.motionMode);
    return {
        ...raw,
        id: raw.id || [defaults.layerPrefix, index + ONE].join(strings.empty),
        label: raw.label || raw.id || role,
        role,
        stack,
        motionMode,
        visible: raw.visible !== false,
        locked: Boolean(raw.locked ?? defaults.locked),
        opacity: clamp(raw.opacity, bounds.minOpacity, bounds.maxOpacity, defaults.opacity),
        scale: clamp(raw.scale, bounds.minScale, bounds.maxScale, defaults.scale),
        offsetX: Number(raw.offsetX) || defaults.offsetX,
        offsetY: Number(raw.offsetY) || defaults.offsetY,
        parallaxDepth: clamp(raw.parallaxDepth, bounds.minParallax, bounds.maxParallax, defaults.parallaxDepth),
        clipToViewport: raw.clipToViewport !== false,
        loop: {
            durationMs: clamp(
                raw.loop?.durationMs ?? raw.motion?.durationMs,
                bounds.minDurationMs,
                bounds.maxDurationMs,
                defaults.durationMs,
            ),
            speedX: Number(raw.loop?.speedX ?? raw.motion?.deltaSourcePixels?.x ?? defaults.speedX) || defaults.speedX,
            speedY: Number(raw.loop?.speedY ?? raw.motion?.deltaSourcePixels?.y ?? defaults.speedY) || defaults.speedY,
            repeatX: raw.loop?.repeatX !== false,
            repeatY: Boolean(raw.loop?.repeatY ?? (role === roles.particles)),
            tileSize: clamp(
                raw.loop?.tileSize ?? raw.tileSizeSourcePixels,
                bounds.minTileSize,
                bounds.maxTileSize,
                defaults.tileSize,
            ),
        },
    };
}

/** Returns any authored scene override for `sceneId`, or null. */
export function GetSceneBackdropOverride(sceneId)
{
    if (!sceneId)
    {
        return null;
    }
    const raw = activeTable()?.scenes?.[sceneId];
    return raw && typeof raw === types.object ? raw : null;
}

/** Applies authored viewport crop & layer overrides on top of a dressed layered scene. */
export function ApplySceneBackdropOverride(scene, extraLayers = [])
{
    if (!scene)
    {
        return null;
    }
    const override = GetSceneBackdropOverride(scene.id);
    if (!override && !extraLayers?.length)
    {
        return scene;
    }
    const baseLayers = Array.isArray(override?.layers) && override.layers.length
        ? override.layers
        : (scene.layers ?? []);
    const combined = [...baseLayers, ...(extraLayers ?? [])]
        .map((layer, index) => NormalizeBackdropLayer(layer, index))
        .filter((layer) => layer.visible !== false);
    return {
        ...scene,
        label: override?.label || scene.label,
        viewport: override?.viewport ? NormalizeBackdropViewport(override.viewport) : scene.viewport,
        layers: combined,
    };
}

function ruleMatches(rule, ctx)
{
    if (!rule || !rule.sceneId)
    {
        return false;
    }
    if (rule.seatId && rule.seatId !== ctx.seatId)
    {
        return false;
    }
    if (rule.regionId && rule.regionId !== ctx.regionId)
    {
        return false;
    }
    if (rule.nodeType && rule.nodeType !== ctx.nodeType)
    {
        return false;
    }
    if (rule.terrain && rule.terrain !== ctx.terrain)
    {
        return false;
    }
    if (rule.timeId && rule.timeId !== ctx.timeId)
    {
        return false;
    }
    if (rule.weatherId && rule.weatherId !== ctx.weatherId)
    {
        return false;
    }
    if (Array.isArray(rule.nodeTags) && rule.nodeTags.length)
    {
        const tags = new Set(ctx.nodeTags ?? []);
        if (!rule.nodeTags.every((tag) => tags.has(tag)))
        {
            return false;
        }
    }
    return true;
}

/** Returns all matching rules for `context` along with exact weighted probability percentages. */
export function MatchAllBackdropRules(context = {}, table = activeTable())
{
    const list = Array.isArray(table?.rules) ? table.rules : [];
    const matched = list.filter((rule) => ruleMatches(rule, context));
    const totalWeight = matched.reduce(
        (sum, rule) => sum + Math.max(bounds.minWeight, Number(rule.weight) || defaults.weight),
        ZERO,
    );
    return matched.map((rule) =>
    {
        const w = Math.max(bounds.minWeight, Number(rule.weight) || defaults.weight);
        return {
            rule,
            sceneId: rule.sceneId,
            weight: w,
            percent: totalWeight > ZERO
                ? Math.round((w / totalWeight) * validation.percentScale)
                : ZERO,
            extraLayers: Array.isArray(rule.extraLayers) ? rule.extraLayers : [],
        };
    });
}

/**
 * Deterministically selects a matching Seat / Region / Node-Type / Node-Tag backdrop rule using
 * presentationHash (never consuming gameplay RNG). Returns null when no custom rules match.
 */
export function MatchBackdropRule(context = {}, table = activeTable())
{
    const candidates = MatchAllBackdropRules(context, table);
    if (!candidates.length)
    {
        return null;
    }
    const totalWeight = candidates.reduce((sum, entry) => sum + entry.weight, ZERO);
    const seed = [
        context.seedString ?? strings.empty,
        context.nodeId ?? strings.empty,
        context.regionId ?? strings.empty,
        hash.seedSuffix,
    ].join(hash.separator);
    let pick = presentationHash(seed) % totalWeight;
    for (const entry of candidates)
    {
        if (pick < entry.weight)
        {
            return entry;
        }
        pick -= entry.weight;
    }
    return candidates[ZERO];
}

/** Validates a combatBackdropOverrides table before saving, returning structured warnings. */
export function ValidateBackdropOverrides(table)
{
    const issues = [];
    for (const [sceneId, scene] of Object.entries(table?.scenes ?? {}))
    {
        const layers = Array.isArray(scene?.layers) ? scene.layers : [];
        if (layers.length > validation.maxLayersWarn)
        {
            issues.push({
                kind: validation.issueKinds.tooManyLayers,
                id: sceneId,
                count: layers.length,
            });
        }
        for (const layer of layers)
        {
            if (!String(layer?.asset || strings.empty).trim())
            {
                issues.push({
                    kind: validation.issueKinds.emptyAsset,
                    id: sceneId,
                    layerId: layer?.id || strings.empty,
                });
            }
            if (layer?.motionMode === motionModes.loop
                && !(Number(layer?.loop?.speedX) || ZERO)
                && !(Number(layer?.loop?.speedY) || ZERO))
            {
                issues.push({
                    kind: validation.issueKinds.zeroSpeedLoop,
                    id: sceneId,
                    layerId: layer?.id || strings.empty,
                });
            }
        }
    }
    for (const rule of table?.rules ?? [])
    {
        if (!String(rule?.sceneId || strings.empty).trim())
        {
            issues.push({
                kind: validation.issueKinds.missingScene,
                id: rule?.id || strings.empty,
            });
        }
    }
    return issues;
}
