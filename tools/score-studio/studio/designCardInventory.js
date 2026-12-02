import { CardArtSpriteInventory, proceduralDefinitionArt } from '../../../src/ui/cardArtComposition.js';
import { EditableCardSprites } from '../../../src/ui/cardArtOverrides.js';

/** Build the same local stack against the currently active shared-rule registry. */
export function DesignCardInventory(def, registries)
{
    const art = proceduralDefinitionArt({ ...def, art: undefined }, { registries });
    if (!art?.componentArt?.sprites && !art?.globalLayers?.length)
    {
        return null;
    }
    const sprites = CardArtSpriteInventory(art.componentArt, art.globalLayers, art.layers);
    return EditableCardSprites(sprites, def.art?.layers?.added, registries);
}
