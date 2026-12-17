// The card art assets a layer can take, by kind, read from the generated card art catalogs.
import { layeredCardArtCatalog } from './layeredCardArt.generated.js';
import { reviewedCardArtCatalog } from './reviewedCardArt.generated.js';
import { cardEffectComponents as effectComponents } from './cardEffectComponents.generated.js';

const ASSET_KINDS = ['background', 'effect', 'object'];
const EXTENDED_KINDS = ['background', 'effect', 'object', 'symbol', 'cue'];
const DEFAULT_KIND = 'object';

/** Asset ids whose name has this kind (background, effect or object) as a part. */
export function CardArtAssetsOfKind(kind)
{
    const combined = { ...layeredCardArtCatalog.assets, ...effectComponents.assets };
    return Object.keys(combined).filter((assetId) =>
    {
        return combined[assetId].kind === kind || assetId.split('.').includes(kind);
    });
}

/** The kind (background, effect or object) an asset id names, or null for any other asset. */
export function CardArtAssetKind(assetId)
{
    if (effectComponents.assets[assetId])
    {
        return effectComponents.assets[assetId].kind;
    }
    const parts = String(assetId).split('.');
    return ASSET_KINDS.find((kind) => parts.includes(kind)) ?? null;
}

/** Classifies any catalog asset into background, object, effect, symbol, or cue. */
export function CardArtAssetCategory(assetId)
{
    const parts = String(assetId).split('.');
    return EXTENDED_KINDS.find((kind) => parts.includes(kind)) ?? DEFAULT_KIND;
}

/** Every unique cutout asset across both layered and reviewed catalogs, with id, name, path, kind. */
export function AllCardArtAssets()
{
    const combined = {
        ...reviewedCardArtCatalog.assets,
        ...layeredCardArtCatalog.assets,
        ...effectComponents.assets,
    };
    return Object.entries(combined).map(([id, entry]) => (
        {
            id,
            name: entry.name ?? id,
            path: entry.path,
            kind: entry.kind ?? CardArtAssetCategory(id),
            category: entry.category,
        }
    ));
}

export const cardArtBackgroundAssets = CardArtAssetsOfKind('background');
export const cardArtEffectAssets = CardArtAssetsOfKind('effect');
export const cardArtObjectAssets = CardArtAssetsOfKind('object');
