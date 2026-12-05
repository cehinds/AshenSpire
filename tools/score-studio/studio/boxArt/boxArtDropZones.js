// The two drop zones of a deck tile while a card is dragged over it: the art part at the top
// ("Use as box art") and the rest ("Add to deck"). Pure, so a test can run the hit test.
import boxArtConfig from './boxArt.json' with { type: 'json' };

const { drop } = boxArtConfig;
const { zones } = drop;
const NO_ZONE = null;

/** True when dragging this kind over a tile of the target kind can set the target's box art. */
export function IsArtDrop(dragKind, targetKind)
{
    return Boolean(drop.dragKinds[dragKind]?.includes(targetKind));
}

/** True for the gallery views whose tiles are tall enough to split into two zones. */
export function ViewSplitsZones(view)
{
    return drop.views.includes(view);
}

/**
 * The zone a point in the tile is in. fractionDown: 0 at the tile's top edge, 1 at its bottom.
 * A tile in wholeTileArt is the art zone everywhere; null when the drag cannot set art here,
 * which includes a view that does not split its tiles.
 */
export function DropZoneAt(dragKind, targetKind, fractionDown, view)
{
    if (!IsArtDrop(dragKind, targetKind) || !ViewSplitsZones(view))
    {
        return NO_ZONE;
    }
    if (drop.wholeTileArt.includes(targetKind))
    {
        return zones.art;
    }
    return fractionDown < drop.artShare
        ? zones.art
        : zones.add;
}

/** How far down a tile a pointer is, from 0 to 1; a tile with no height reads 0. */
export function FractionDown(pointerY, box)
{
    if (!box.height)
    {
        return 0;
    }
    const fraction = (pointerY - box.top) / box.height;
    return Math.min(1, Math.max(0, fraction));
}

/** The zones a tile of this kind shows while a card is dragged over it, top to bottom. */
export function ZonesShown(dragKind, targetKind, view)
{
    if (!IsArtDrop(dragKind, targetKind) || !ViewSplitsZones(view))
    {
        return [];
    }
    return drop.wholeTileArt.includes(targetKind)
        ? [zones.art]
        : [
            zones.art,
            zones.add,
        ];
}
