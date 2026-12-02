// The card art assets a layer can take, by kind, read from the generated layered art catalog.
import { layeredCardArtCatalog } from './layeredCardArt.generated.js';

/** Asset ids whose name has this kind (background, effect or object) as a part. */
export function CardArtAssetsOfKind(kind)
{
    return Object.keys(layeredCardArtCatalog.assets).filter((assetId) =>
    {
        return assetId.split('.').includes(kind);
    });
}

const ASSET_KINDS = ['background', 'effect', 'object'];

/** The kind (background, effect or object) an asset id names, or null for any other asset. */
export function CardArtAssetKind(assetId)
{
    const parts = String(assetId).split('.');
    return ASSET_KINDS.find((kind) => parts.includes(kind)) ?? null;
}

export const cardArtBackgroundAssets = CardArtAssetsOfKind('background');
export const cardArtEffectAssets = CardArtAssetsOfKind('effect');
export const cardArtObjectAssets = CardArtAssetsOfKind('object');
