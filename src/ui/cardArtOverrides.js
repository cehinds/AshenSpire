// Card art layer overrides: a card's own choices beat its first matching tag's art, which beats
// the maneuver default. Art only; no card text or rule is ever read from here.
import { layeredCardArtCatalog } from '../content/layeredCardArt.generated.js';
import {
    CardArtCutout,
    CardArtPreset,
    CardArtPresetParts,
} from './cardStatusSymbols.js';
import { balance } from '../content/balance.js';
import { AddedCardSprites, PinnedStack, WithSpriteTransform } from './cardDesignGeometry.js';

const BACKGROUND_LAYER = balance.cardArt.fixedLayer;
const GLOBAL_PREFIX = 'global-';
const APPLY_STATUS_OP = 'applyStatus';
const NO_PREFIXES = Object.freeze({ keyword: '', status: '' });

function layerConfig(registries)
{
    return registries?.balance?.cardArt ?? balance.cardArt;
}

/** True when config allows hiding this layer (explicit canHide or a configured procedural prefix). */
export function CanHideCardArtLayer(layerId, registries = null)
{
    const config = layerConfig(registries);
    if (layerId.startsWith(GLOBAL_PREFIX))
    {
        return true;
    }
    if (Object.hasOwn(config?.layers || {}, layerId))
    {
        return config.layers[layerId]?.canHide === true;
    }
    const prefixes = config?.proceduralLayers?.hideablePrefixes || [];
    return prefixes.some((prefix) => layerId.startsWith(prefix));
}

function tagAssetFor(tagArt, layerId, tags, priorities)
{
    const byTag = tagArt?.[layerId];
    const preferred = (priorities?.[layerId] || []).filter(tag => tags.includes(tag));
    const ordered = [...new Set([...preferred, ...tags])];
    const matching = ordered.find((tag) => Object.hasOwn(byTag || {}, tag));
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

function appliedStatuses(effects)
{
    return (effects || [])
        .filter((effect) => effect?.op === APPLY_STATUS_OP && typeof effect.status === 'string')
        .map((effect) => effect.status);
}

// A card matches tag art by its tags, then its keywords and the statuses it applies.
function matchTags(def, tags, prefixes)
{
    const keywords = (def?.keywords || []).map((keyword) => prefixes.keyword + keyword);
    const statuses = appliedStatuses(def?.effects).map((status) => prefixes.status + status);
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
    priorities,
)
{
    const own = cardLayers?.assets?.[layerId];
    return own || tagAssetFor(tagArt, layerId, tags, priorities);
}

function withAsset(sprite, assetId, config)
{
    if (!assetId || assetId === sprite.assetId)
    {
        return sprite;
    }
    const preset = CardArtPreset(config, assetId);
    if (preset && sprite.id !== BACKGROUND_LAYER)
    {
        const parts = CardArtPresetParts(config, assetId, sprite.id);
        return parts.length ? { ...sprite, assetId, label: preset.label, parts } : sprite;
    }
    const asset = Object.hasOwn(layeredCardArtCatalog.assets, assetId)
        ? layeredCardArtCatalog.assets[assetId]
        : CardArtCutout(config, assetId);
    if (!asset)
    {
        return sprite;
    }
    const { parts, ...single } = sprite;
    return {
        ...single,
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
    const stacked = sprites.filter((sprite) =>
    {
        return sprite.id !== BACKGROUND_LAYER && (!layerIds || layerIds.includes(sprite.id));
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

export function EditableCardSprites(sprites, added, registries)
{
    if (!added)
    {
        return sprites;
    }
    const above = Math.max(0, ...sprites.map(sprite => Number(sprite.css.zIndex) || 0));
    const extras = AddedCardSprites(added, layerConfig(registries), withAsset, above);
    const ids = new Set(sprites.map(sprite => sprite.id));
    return [...sprites, ...extras.filter(sprite => !ids.has(sprite.id))];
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
    const cardLayers = def?.art?.layers;
    const hidden = new Set(cardLayers?.hidden || []);
    const matching = matchTags(def, tags, config?.matchPrefixes || NO_PREFIXES);
    const candidates = EditableCardSprites(componentArt.sprites, cardLayers?.added, registries);
    let sprites = candidates.map((sprite) =>
    {
        const assetId = assetFor(
            sprite.id,
            cardLayers,
            config?.tagArt,
            matching,
            config?.tagArtPriority,
        );
        return WithSpriteTransform(withAsset(sprite, assetId, config), cardLayers?.transforms?.[sprite.id]);
    });
    if (cardLayers?.order?.length || Object.keys(cardLayers?.locked || {}).length)
    {
        const ranked = LayerStackOrder(sprites, cardLayers.order).reverse();
        const order = PinnedStack(ranked, cardLayers.locked).reverse();
        sprites = restacked(
            sprites,
            order,
            null,
        );
    }
    const background = sprites.find((sprite) => sprite.id === BACKGROUND_LAYER);
    const visible = sprites.filter((sprite) =>
    {
        const hideable = CanHideCardArtLayer(sprite.id, registries)
            || Object.hasOwn(cardLayers?.added || {}, sprite.id);
        return !(hideable && hidden.has(sprite.id));
    });
    const path = background?.path ?? componentArt.path;
    const sameLayers = visible.length === componentArt.sprites.length
        && visible.every((sprite, index) => sprite === componentArt.sprites[index]);
    if (sameLayers && path === componentArt.path)
    {
        return componentArt;
    }
    return {
        ...componentArt,
        sprites: visible,
        path,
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
