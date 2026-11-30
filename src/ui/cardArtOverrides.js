// Card art layer overrides: a card's own choices beat its first matching tag's art, which beats
// the maneuver default. Art only; no card text or rule is ever read from here.
import { layeredCardArtCatalog } from '../content/layeredCardArt.generated.js';
import { balance } from '../content/balance.js';

const BACKGROUND_LAYER = 'background';

function layerConfig(registries)
{
    return registries?.balance?.cardArt ?? balance.cardArt;
}

function tagAssetFor(tagArt, layerId, tags)
{
    const byTag = tagArt?.[layerId];
    const matching = tags.find((tag) => Object.hasOwn(byTag || {}, tag));
    return matching === undefined
        ? null
        : byTag[matching];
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
    return assetId && Object.hasOwn(layeredCardArtCatalog.assets, assetId)
        ? assetId
        : null;
}

function withAsset(sprite, assetId)
{
    if (!assetId || assetId === sprite.assetId)
    {
        return sprite;
    }
    const asset = layeredCardArtCatalog.assets[assetId];
    return {
        ...sprite,
        assetId,
        path: asset.path,
        label: asset.name,
    };
}

/** Ids of the stackable layers, bottom to top: the card's order first, the rest by z-index. */
export function LayerStackOrder(sprites, order = [])
{
    const stacked = sprites.filter((sprite) => sprite.id !== BACKGROUND_LAYER);
    const byZIndex = [...stacked].sort((first, second) =>
    {
        return Number(first.css.zIndex) - Number(second.css.zIndex);
    });
    const ranked = [
        ...order.filter((id) => stacked.some((sprite) => sprite.id === id)),
        ...byZIndex.map((sprite) => sprite.id).filter((id) => !order.includes(id)),
    ];
    return ranked;
}

// The sorted z-index slots are dealt out again in the card's order, so only the order changes.
function restacked(sprites, order)
{
    const ids = LayerStackOrder(sprites, order);
    const slots = sprites
        .filter((sprite) => sprite.id !== BACKGROUND_LAYER)
        .map((sprite) => Number(sprite.css.zIndex))
        .sort((first, second) => first - second);
    return sprites.map((sprite) =>
    {
        const slot = ids.indexOf(sprite.id);
        if (slot < 0)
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
export function applyCardArtOverrides(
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
    let sprites = componentArt.sprites.map((sprite) =>
    {
        const assetId = assetFor(
            sprite.id,
            cardLayers,
            config?.tagArt,
            tags,
        );
        return withAsset(sprite, assetId);
    });
    if (cardLayers?.order?.length)
    {
        sprites = restacked(sprites, cardLayers.order);
    }
    const background = sprites.find((sprite) => sprite.id === BACKGROUND_LAYER);
    const visible = sprites.filter((sprite) =>
    {
        const canHide = config?.layers?.[sprite.id]?.canHide !== false;
        return !(canHide && hidden.has(sprite.id));
    });
    return {
        ...componentArt,
        sprites: visible,
        path: background?.path ?? componentArt.path,
    };
}
