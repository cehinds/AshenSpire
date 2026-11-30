// The card art assets a layer can take, by kind, read from the generated layered art catalog.
import { layeredCardArtCatalog } from './layeredCardArt.generated.js';

function idsOfKind(kind)
{
    return Object.keys(layeredCardArtCatalog.assets).filter((assetId) =>
    {
        return assetId.split('.').includes(kind);
    });
}

export const cardArtBackgroundAssets = idsOfKind('background');
export const cardArtEffectAssets = idsOfKind('effect');
export const cardArtObjectAssets = idsOfKind('object');
