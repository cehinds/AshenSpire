// The card art assets a layer can take, by kind, read from the generated card art catalogs.
import { layeredCardArtCatalog } from './layeredCardArt.generated.js';
import { reviewedCardArtCatalog } from './reviewedCardArt.generated.js';

const ASSET_KINDS = ['background', 'effect', 'object'];
const EXTENDED_KINDS = ['background', 'effect', 'object', 'symbol', 'cue'];
const DEFAULT_KIND = 'object';

/** Asset ids whose name has this kind (background, effect or object) as a part. */
export function CardArtAssetsOfKind(kind)
{
    return Object.keys(layeredCardArtCatalog.assets).filter((assetId) =>
    {
        return assetId.split('.').includes(kind);
    });
}

/** The kind (background, effect or object) an asset id names, or null for any other asset. */
export function CardArtAssetKind(assetId)
{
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
    };
    return Object.entries(combined).map(([id, entry]) => (
        {
            id,
            name: entry.name ?? id,
            path: entry.path,
            kind: CardArtAssetCategory(id),
        }
    ));
}

export const cardArtBackgroundAssets = CardArtAssetsOfKind('background');
export const cardArtEffectAssets = CardArtAssetsOfKind('effect');
export const cardArtObjectAssets = CardArtAssetsOfKind('object');
