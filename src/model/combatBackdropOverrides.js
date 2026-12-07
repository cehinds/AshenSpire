// Runtime registry for Unity-style combat backdrop overrides: viewport crop/zoom, fixed vs.
// parallax vs. seamless looping oversized layers, rear/foreground stack routing, and deterministic
// Act/Seat/Region/Node-Tag selection rules (plus live Studio Playtest overlays).
import { combatBackdropOverrides as stockOverrides } from '../content/generated/combatBackdropOverrides.js';

export const LIVE_BACKDROP_STORAGE_KEY = 'studioLiveBackdrops';
const MIN_VIEWPORT_FRAC = 0.25;
const MAX_VIEWPORT_FRAC = 1;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const MIN_FLOOR_PCT = 35;
const MAX_FLOOR_PCT = 95;

let liveOverlay = null;
let revision = 0;

function readSessionOverlay()
{
    try
    {
        if (typeof window === 'undefined' || !window.sessionStorage)
        {
            return null;
        }
        const search = String(window.location?.search || '');
        if (!search.includes('studioDebug=1'))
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
    let value = 2166136261;
    for (const char of String(text ?? ''))
    {
        value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
    }
    return value;
}

function activeTable()
{
    if (liveOverlay && typeof liveOverlay === 'object')
    {
        return liveOverlay;
    }
    const session = readSessionOverlay();
    if (session && typeof session === 'object')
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
    liveOverlay = nextOverrides && typeof nextOverrides === 'object'
        ? structuredClone(nextOverrides)
        : null;
    revision += 1;
}

/** Clears live in-memory Studio backdrop overrides, restoring committed JSON. */
export function ResetLiveBackdropOverrides()
{
    liveOverlay = null;
    revision += 1;
}

/** Returns the active backdrop override table (live overlay if set, else stock JSON). */
export function ActiveBackdropOverrides()
{
    return activeTable();
}

/** Normalizes a scene's viewport crop & camera framing object. */
export function NormalizeBackdropViewport(viewport)
{
    const raw = viewport && typeof viewport === 'object' ? viewport : {};
    const width = clamp(raw.width, MIN_VIEWPORT_FRAC, MAX_VIEWPORT_FRAC, 1);
    const height = clamp(raw.height, MIN_VIEWPORT_FRAC, MAX_VIEWPORT_FRAC, 1);
    return {
        x: clamp(raw.x, 0, Math.max(0, 1 - width), 0),
        y: clamp(raw.y, 0, Math.max(0, 1 - height), 0),
        width,
        height,
        floorPercent: clamp(raw.floorPercent, MIN_FLOOR_PCT, MAX_FLOOR_PCT, 75),
        zoom: clamp(raw.zoom, MIN_ZOOM, MAX_ZOOM, 1),
    };
}

/** Normalizes a single layer's motion mode, stack band, and transform properties. */
export function NormalizeBackdropLayer(layer, index = 0)
{
    const raw = layer && typeof layer === 'object' ? layer : {};
    const role = raw.role || 'backdrop';
    const isEffectRole = role === 'filter' || role === 'particles';
    const stack = raw.stack === 'foreground' || (raw.stack !== 'rear' && isEffectRole)
        ? 'foreground'
        : 'rear';
    const motionMode = ['fixed', 'parallax', 'loop'].includes(raw.motionMode)
        ? raw.motionMode
        : role === 'particles'
            ? 'loop'
            : 'fixed';
    return {
        ...raw,
        id: raw.id || `layer_${index + 1}`,
        label: raw.label || raw.id || role,
        role,
        stack,
        motionMode,
        visible: raw.visible !== false,
        locked: Boolean(raw.locked),
        opacity: clamp(raw.opacity, 0, 1, 1),
        scale: clamp(raw.scale, 0.2, 4, 1),
        offsetX: Number(raw.offsetX) || 0,
        offsetY: Number(raw.offsetY) || 0,
        parallaxDepth: clamp(raw.parallaxDepth, -1, 1, 0),
        clipToViewport: raw.clipToViewport !== false,
        loop: {
            durationMs: clamp(raw.loop?.durationMs ?? raw.motion?.durationMs, 1000, 120000, 24000),
            speedX: Number(raw.loop?.speedX ?? raw.motion?.deltaSourcePixels?.x ?? 0) || 0,
            speedY: Number(raw.loop?.speedY ?? raw.motion?.deltaSourcePixels?.y ?? 0) || 0,
            repeatX: raw.loop?.repeatX !== false,
            repeatY: Boolean(raw.loop?.repeatY ?? (role === 'particles')),
            tileSize: clamp(raw.loop?.tileSize ?? raw.tileSizeSourcePixels, 128, 4096, 1024),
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
    return raw && typeof raw === 'object' ? raw : null;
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

/**
 * Deterministically selects a matching Seat / Region / Node-Type / Node-Tag backdrop rule using
 * presentationHash (never consuming gameplay RNG). Returns null when no custom rules match.
 */
export function MatchBackdropRule(context = {}, table = activeTable())
{
    const rules = Array.isArray(table?.rules) ? table.rules : [];
    const matched = rules.filter((rule) => ruleMatches(rule, context));
    if (!matched.length)
    {
        return null;
    }
    const totalWeight = matched.reduce((sum, rule) => sum + Math.max(1, Number(rule.weight) || 1), 0);
    const seed = `${context.seedString ?? ''}:${context.nodeId ?? ''}:${context.regionId ?? ''}:backdrop-rule`;
    let pick = presentationHash(seed) % totalWeight;
    for (const rule of matched)
    {
        const w = Math.max(1, Number(rule.weight) || 1);
        if (pick < w)
        {
            return {
                rule,
                sceneId: rule.sceneId,
                extraLayers: Array.isArray(rule.extraLayers) ? rule.extraLayers : [],
            };
        }
        pick -= w;
    }
    return {
        rule: matched[0],
        sceneId: matched[0].sceneId,
        extraLayers: Array.isArray(matched[0].extraLayers) ? matched[0].extraLayers : [],
    };
}
