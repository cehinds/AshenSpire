// Card art layer overrides: a card's own choices beat its first matching tag's art, which beats
// the maneuver default. Art only; no card text or rule is ever read from here.
import { layeredCardArtCatalog } from '../content/layeredCardArt.generated.js';
import { reviewedCardArtCatalog } from '../content/reviewedCardArt.generated.js';
import { cardEffectComponents as effectComponents } from '../content/cardEffectComponents.generated.js';
import { balance } from '../content/balance.js';

const NO_PREFIXES = Object.freeze({
    keyword: '',
    status: '',
});

function layerConfig(registries)
{
    return registries?.balance?.cardArt ?? balance.cardArt;
}

function overrideConfig(registries)
{
    return layerConfig(registries)?.layerOverrides ?? balance.cardArt.layerOverrides;
}

function fixedLayerOf(registries)
{
    return layerConfig(registries)?.fixedLayer ?? balance.cardArt.fixedLayer;
}

const DEFAULT_OVERRIDE_CFG = balance.cardArt.layerOverrides;
const DEFAULT_TYPES = DEFAULT_OVERRIDE_CFG.types;
const DEFAULT_CUSTOM_SRC = DEFAULT_OVERRIDE_CFG.customSource;
const CUSTOM_URL_RE = /^(?:https?:|data:image\/|\/)/i;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|svg|avif)(?:[?#].*)?$/i;
const PATH_SPLIT_RE = /[/?#]/;

function isCustomImageSource(value)
{
    if (typeof value !== DEFAULT_TYPES.string)
    {
        return false;
    }
    const trimmed = value.trim();
    if (!trimmed)
    {
        return false;
    }
    return CUSTOM_URL_RE.test(trimmed)
        || (trimmed.includes(DEFAULT_CUSTOM_SRC.slash) && IMAGE_EXT_RE.test(trimmed));
}

function lookupAsset(assetId)
{
    if (!assetId)
    {
        return null;
    }
    if (Object.hasOwn(layeredCardArtCatalog.assets, assetId))
    {
        return layeredCardArtCatalog.assets[assetId];
    }
    if (Object.hasOwn(reviewedCardArtCatalog.assets, assetId))
    {
        return reviewedCardArtCatalog.assets[assetId];
    }
    if (Object.hasOwn(effectComponents.assets, assetId))
    {
        return effectComponents.assets[assetId];
    }
    if (isCustomImageSource(assetId))
    {
        const clean = assetId.trim();
        const name = clean.startsWith(DEFAULT_CUSTOM_SRC.dataImagePrefix)
            ? DEFAULT_CUSTOM_SRC.pastedLabel
            : clean.split(PATH_SPLIT_RE).filter(Boolean).pop() || clean;
        return { path: clean, name };
    }
    return null;
}

function clampNumber(value, min, max)
{
    if (typeof value !== DEFAULT_TYPES.number || !Number.isFinite(value))
    {
        return null;
    }
    return Math.max(min, Math.min(max, value));
}

function validHex(value, cfg)
{
    if (typeof value !== cfg.types.string)
    {
        return null;
    }
    const trimmed = value.trim();
    const pattern = new RegExp(cfg.hexColorPattern, cfg.regexFlags);
    return pattern.test(trimmed)
        ? trimmed
        : null;
}

function shiftPercent(current, delta, cfg)
{
    if (delta === null || delta === cfg.zeroOffset || typeof current !== cfg.types.string)
    {
        return null;
    }
    if (!current.endsWith(cfg.percentSuffix))
    {
        return null;
    }
    const base = Number.parseFloat(current);
    return Number.isFinite(base)
        ? `${base + delta}${cfg.percentSuffix}`
        : null;
}

function readClampedTransform(transform, cfg)
{
    const { limits } = cfg;
    const uniformScale = clampNumber(transform.scale, limits.scaleMin, limits.scaleMax);
    const scaleX = clampNumber(transform.scaleX, limits.scaleMin, limits.scaleMax) ?? uniformScale;
    const scaleY = clampNumber(transform.scaleY, limits.scaleMin, limits.scaleMax) ?? uniformScale;
    return {
        opacity: clampNumber(transform.opacity, limits.opacityMin, limits.opacityMax),
        rotation: clampNumber(transform.rotation, limits.rotationMin, limits.rotationMax),
        scaleX,
        scaleY,
        flipX: transform.flipX === true,
        flipY: transform.flipY === true,
        offsetX: clampNumber(transform.x, limits.offsetMin, limits.offsetMax),
        offsetY: clampNumber(transform.y, limits.offsetMin, limits.offsetMax),
        blendMode: cfg.blendModes.includes(transform.blendMode)
            ? transform.blendMode
            : null,
        hue: clampNumber(transform.hue, limits.hueMin, limits.hueMax),
        saturate: clampNumber(transform.saturate, limits.saturateMin, limits.saturateMax),
        brightness: clampNumber(transform.brightness, limits.brightnessMin, limits.brightnessMax),
        contrast: clampNumber(transform.contrast, limits.contrastMin, limits.contrastMax),
        glowRadius: clampNumber(transform.glowRadius, limits.glowRadiusMin, limits.glowRadiusMax),
        glowColor: validHex(transform.glowColor, cfg),
        tintColor: validHex(transform.tintColor, cfg),
    };
}

function scaleExpression(parsed, cfg)
{
    const baseX = parsed.scaleX ?? cfg.defaultScale;
    const baseY = parsed.scaleY ?? cfg.defaultScale;
    const finalX = parsed.flipX
        ? baseX * cfg.flipFactor
        : baseX;
    const finalY = parsed.flipY
        ? baseY * cfg.flipFactor
        : baseY;
    if (finalX === cfg.defaultScale && finalY === cfg.defaultScale)
    {
        return null;
    }
    const { css } = cfg;
    return finalX === finalY
        ? `${css.scalePrefix}${finalX}${css.closeParen}`
        : `${css.scalePrefix}${finalX}${css.commaSpace}${finalY}${css.closeParen}`;
}

function filterExpression(parsed, cfg)
{
    const { css } = cfg;
    const parts = [];
    if (parsed.hue !== null && parsed.hue !== cfg.zeroOffset)
    {
        parts.push(`${css.hueRotatePrefix}${parsed.hue}${css.degEnd}`);
    }
    if (parsed.saturate !== null && parsed.saturate !== cfg.defaultPercent)
    {
        parts.push(`${css.saturatePrefix}${parsed.saturate}${cfg.percentSuffix}${css.closeParen}`);
    }
    if (parsed.brightness !== null && parsed.brightness !== cfg.defaultPercent)
    {
        parts.push(`${css.brightnessPrefix}${parsed.brightness}${cfg.percentSuffix}${css.closeParen}`);
    }
    if (parsed.contrast !== null && parsed.contrast !== cfg.defaultPercent)
    {
        parts.push(`${css.contrastPrefix}${parsed.contrast}${cfg.percentSuffix}${css.closeParen}`);
    }
    if (parsed.glowRadius !== null && parsed.glowRadius > cfg.zeroOffset && parsed.glowColor)
    {
        parts.push(`${css.dropShadowPrefix}${parsed.glowRadius}${css.pxSpace}${parsed.glowColor}${css.closeParen}`);
    }
    return parts.join(css.space);
}

function withTransform(sprite, transform, cfg, tintScale)
{
    if (!transform || typeof transform !== cfg.types.object)
    {
        return sprite;
    }
    const { css } = cfg;
    const parsed = readClampedTransform(transform, cfg);
    const nextCss = { ...sprite.css };
    let changed = false;
    if (parsed.opacity !== null && String(parsed.opacity) !== String(sprite.css?.opacity ?? ''))
    {
        nextCss.opacity = String(parsed.opacity);
        changed = true;
    }
    const shiftedLeft = shiftPercent(sprite.css?.left, parsed.offsetX, cfg);
    if (shiftedLeft !== null)
    {
        nextCss.left = shiftedLeft;
        changed = true;
    }
    const shiftedTop = shiftPercent(sprite.css?.top, parsed.offsetY, cfg);
    if (shiftedTop !== null)
    {
        nextCss.top = shiftedTop;
        changed = true;
    }
    const extras = [];
    if (parsed.rotation !== null && parsed.rotation !== cfg.zeroOffset)
    {
        extras.push(`${css.rotatePrefix}${parsed.rotation}${css.degEnd}`);
    }
    const scalePart = scaleExpression(parsed, cfg);
    if (scalePart)
    {
        extras.push(scalePart);
    }
    if (extras.length)
    {
        const baseTransform = sprite.css?.transform || cfg.defaultTransform;
        nextCss.transform = `${baseTransform}${css.space}${extras.join(css.space)}`;
        changed = true;
    }
    if (parsed.blendMode && parsed.blendMode !== (sprite.css?.mixBlendMode || cfg.defaultBlendMode))
    {
        nextCss.mixBlendMode = parsed.blendMode;
        changed = true;
    }
    const filterPart = filterExpression(parsed, cfg);
    if (filterPart)
    {
        const baseFilter = sprite.css?.filter && sprite.css.filter !== cfg.backgroundNone
            ? sprite.css.filter
            : '';
        nextCss.filter = baseFilter
            ? `${baseFilter}${css.space}${filterPart}`
            : filterPart;
        changed = true;
    }
    let layerTint = null;
    if (parsed.tintColor)
    {
        layerTint = {
            color: parsed.tintColor,
            scale: tintScale,
        };
        changed = true;
    }
    if (!changed)
    {
        return sprite;
    }
    const updated = { ...sprite, css: nextCss };
    if (layerTint)
    {
        updated.layerTint = layerTint;
        delete updated.etherealTint;
    }
    return updated;
}

function backgroundStyleFor(transform, cfg)
{
    if (!transform || typeof transform !== cfg.types.object)
    {
        return null;
    }
    const { css } = cfg;
    const parsed = readClampedTransform(transform, cfg);
    const parts = [];
    const movedX = parsed.offsetX !== null && parsed.offsetX !== cfg.zeroOffset;
    const movedY = parsed.offsetY !== null && parsed.offsetY !== cfg.zeroOffset;
    if (movedX || movedY)
    {
        const shiftX = parsed.offsetX ?? cfg.zeroOffset;
        const shiftY = parsed.offsetY ?? cfg.zeroOffset;
        parts.push(
            `${css.translatePrefix}${shiftX}${cfg.percentSuffix}${css.commaSpace}${shiftY}${cfg.percentSuffix}${css.closeParen}`,
        );
    }
    if (parsed.rotation !== null && parsed.rotation !== cfg.zeroOffset)
    {
        parts.push(`${css.rotatePrefix}${parsed.rotation}${css.degEnd}`);
    }
    const scalePart = scaleExpression(parsed, cfg);
    if (scalePart)
    {
        parts.push(scalePart);
    }
    const hasOpacity = parsed.opacity !== null && parsed.opacity !== cfg.defaultOpacity;
    const filterPart = filterExpression(parsed, cfg);
    if (!hasOpacity && !parts.length && !filterPart)
    {
        return null;
    }
    return {
        ...(hasOpacity && { opacity: String(parsed.opacity) }),
        ...(parts.length && { transform: parts.join(css.space) }),
        ...(filterPart && { filter: filterPart }),
    };
}

function backgroundColorFor(current, override, cfg)
{
    if (override === undefined)
    {
        return current;
    }
    if (override === cfg.backgroundNone || override === null)
    {
        return null;
    }
    const color = validHex(override, cfg);
    return color
        ? {
            id: cfg.customTintId,
            color,
        }
        : current;
}

function addedSpritesFor(sprites, addedEntries, cfg)
{
    if (!Array.isArray(addedEntries) || !addedEntries.length)
    {
        return [];
    }
    const existingIds = new Set(sprites.map((sprite) => sprite.id));
    let nextZ = Math.max(
        cfg.zeroOffset,
        ...sprites.map((sprite) => Number(sprite.css?.zIndex ?? cfg.zeroOffset)),
    );
    const created = [];
    const spec = cfg.customSprite;
    for (const entry of addedEntries)
    {
        if (!entry?.id || existingIds.has(entry.id))
        {
            continue;
        }
        const asset = lookupAsset(entry.assetId);
        if (!asset)
        {
            continue;
        }
        nextZ += spec.zStep;
        existingIds.add(entry.id);
        created.push({
            id: entry.id,
            assetId: entry.assetId,
            path: asset.path,
            label: entry.label || asset.name || entry.id,
            zIndex: nextZ,
            custom: true,
            css: {
                position: spec.position,
                left: spec.left,
                top: spec.top,
                width: spec.width,
                height: spec.height,
                objectFit: spec.objectFit,
                transformOrigin: spec.transformOrigin,
                transform: cfg.defaultTransform,
                opacity: String(cfg.defaultOpacity),
                mixBlendMode: cfg.defaultBlendMode,
                pointerEvents: spec.pointerEvents,
                zIndex: String(nextZ),
                display: spec.display,
            },
        });
    }
    return created;
}

/** True when config allows hiding this layer (explicit canHide or a configured procedural prefix). */
export function CanHideCardArtLayer(layerId, registries = null)
{
    const config = layerConfig(registries);
    if (Object.hasOwn(config?.layers || {}, layerId))
    {
        return config.layers[layerId]?.canHide === true;
    }
    const prefixes = config?.proceduralLayers?.hideablePrefixes || [];
    return prefixes.some((prefix) => layerId.startsWith(prefix));
}

function tagAssetFor(tagArt, layerId, tags)
{
    const byTag = tagArt?.[layerId];
    const matching = tags.find((tag) => Object.hasOwn(byTag || {}, tag));
    return matching === undefined
        ? null
        : byTag[matching];
}

function hasTagArt(config)
{
    return Object.values(config?.tagArt || {}).some((byTag) =>
    {
        return Object.keys(byTag).length > 0;
    });
}

function appliedStatuses(effects, applyStatusOp)
{
    return (effects || [])
        .filter((effect) => effect?.op === applyStatusOp && typeof effect.status === DEFAULT_TYPES.string)
        .map((effect) => effect.status);
}

// A card matches tag art by its tags, then its keywords and the statuses it applies.
function matchTags(
    def,
    tags,
    prefixes,
    applyStatusOp,
)
{
    const keywords = (def?.keywords || []).map((keyword) => prefixes.keyword + keyword);
    const statuses = appliedStatuses(def?.effects, applyStatusOp)
        .map((status) => prefixes.status + status);
    return [
        ...tags,
        ...keywords,
        ...statuses,
    ];
}

function assetFor(
    layerId,
    cardLayers,
    tagArt,
    tags,
)
{
    const own = cardLayers?.assets?.[layerId];
    const assetId = own || tagAssetFor(tagArt, layerId, tags);
    return lookupAsset(assetId)
        ? assetId
        : null;
}

function withAsset(sprite, assetId)
{
    if (!assetId || assetId === sprite.assetId)
    {
        return sprite;
    }
    const asset = lookupAsset(assetId);
    return {
        ...sprite,
        assetId,
        path: asset.path,
        label: asset.name,
    };
}

/** Ids of the stackable layers, bottom to top: the card's order first, the rest by z-index. */
export function LayerStackOrder(
    sprites,
    order = [],
    layerIds = null,
)
{
    const backgroundLayer = fixedLayerOf(null);
    const stacked = sprites.filter((sprite) =>
    {
        return sprite.id !== backgroundLayer && (!layerIds || layerIds.includes(sprite.id));
    });
    const byZIndex = [...stacked].sort((first, second) =>
    {
        return Number(first.css.zIndex) - Number(second.css.zIndex);
    });
    const ranked = [
        ...order.filter((id) => stacked.some((sprite) => sprite.id === id)),
        ...byZIndex.map((sprite) => sprite.id).filter((id) => !order.includes(id)),
    ];
    // A repeated id keeps its first place, so every layer gets exactly one z-index slot.
    return [...new Set(ranked)];
}

// The sorted z-index slots are dealt out again in the card's order, so only the order changes.
function restacked(
    sprites,
    order,
    layerIds,
)
{
    const ids = LayerStackOrder(
        sprites,
        order,
        layerIds,
    );
    const slots = sprites
        .filter((sprite) => ids.includes(sprite.id))
        .map((sprite) => Number(sprite.css.zIndex))
        .sort((first, second) => first - second);
    return sprites.map((sprite) =>
    {
        const slot = ids.indexOf(sprite.id);
        if (slot < 0 || Number(sprite.css.zIndex) === slots[slot])
        {
            return sprite;
        }
        const css = {
            ...sprite.css,
            zIndex: String(slots[slot]),
        };
        return {
            ...sprite,
            css,
        };
    });
}

/** The composition with tag art and the card's own layer choices applied. */
export function ApplyCardArtOverrides(
    componentArt,
    def,
    tags,
    registries = null,
)
{
    if (!componentArt)
    {
        return componentArt;
    }
    const config = layerConfig(registries);
    const cfg = overrideConfig(registries);
    const backgroundLayer = fixedLayerOf(registries);
    const cardLayers = def?.art?.layers;
    const hidden = new Set(cardLayers?.hidden || []);
    const added = addedSpritesFor(componentArt.sprites, cardLayers?.added, cfg);
    const addedIds = new Set(added.map((sprite) => sprite.id));
    const baseSprites = added.length
        ? [...componentArt.sprites, ...added]
        : componentArt.sprites;
    const matching = matchTags(
        def,
        tags,
        config?.matchPrefixes || NO_PREFIXES,
        cfg.applyStatusOp,
    );
    const tintScale = config?.etherealElementScale ?? balance.cardArt.etherealElementScale;
    let sprites = baseSprites.map((sprite) =>
    {
        const assetId = assetFor(
            sprite.id,
            cardLayers,
            config?.tagArt,
            matching,
        );
        const swapped = withAsset(sprite, assetId);
        return withTransform(swapped, cardLayers?.transforms?.[sprite.id], cfg, tintScale);
    });
    if (cardLayers?.order?.length)
    {
        sprites = restacked(
            sprites,
            cardLayers.order,
            null,
        );
    }
    const background = sprites.find((sprite) => sprite.id === backgroundLayer);
    const visible = sprites.filter((sprite) =>
    {
        const hideable = addedIds.has(sprite.id) || CanHideCardArtLayer(sprite.id, registries);
        return !(hideable && hidden.has(sprite.id));
    });
    const path = background?.path ?? componentArt.path;
    const nextBackgroundColor = backgroundColorFor(
        componentArt.backgroundColor,
        cardLayers?.backgroundColor,
        cfg,
    );
    const backgroundStyle = backgroundStyleFor(cardLayers?.transforms?.[backgroundLayer], cfg);
    const sameBackgroundColor = nextBackgroundColor === componentArt.backgroundColor;
    const sameLayers = visible.length === componentArt.sprites.length
        && visible.every((sprite, index) => sprite === componentArt.sprites[index]);
    if (sameLayers && path === componentArt.path && sameBackgroundColor && !backgroundStyle)
    {
        return componentArt;
    }
    return {
        ...componentArt,
        sprites: visible,
        path,
        backgroundColor: nextBackgroundColor,
        ...(backgroundStyle && { backgroundStyle }),
    };
}

/** A composition (simple or procedural) with its component art overridden. */
export function ApplyCompositionOverrides(
    composition,
    def,
    tags,
    registries = null,
)
{
    const cardLayers = def?.art?.layers;
    const untouched = !cardLayers && !hasTagArt(layerConfig(registries));
    if (!composition?.componentArt || untouched)
    {
        return composition;
    }
    const componentArt = ApplyCardArtOverrides(
        composition.componentArt,
        def,
        tags,
        registries,
    );
    if (componentArt === composition.componentArt && componentArt.path === composition.path)
    {
        return composition;
    }
    return {
        ...composition,
        path: componentArt.path,
        componentArt,
    };
}
