// One gallery tile, the mockup's renderTile: art or preview, kind chip, check box, three-dot
// menu button, name and subtitle. Cards and equipment hold a real face and take the card shape.
// The Boxes and List views build their own tiles.
import gallery from '../config/galleryConfig.js';
import { DomTag } from '../../kit/dom.js';
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { HasStaleText } from '../../cardText.js';
import { El, Highlight } from '../kit/el.js';
import { RenderBoxTile } from './galleryBoxTile.js';
import { RenderListRow } from './galleryListRow.js';
import {
    ArtNode,
    CheckBox,
    KindBadge,
    MoreButton,
    TileShell,
    ActiveBadge,
} from './galleryTileParts.js';

const { classes, kinds } = gallery;
const { views } = galleryViews;
const CARD_SIZED_KINDS = new Set(gallery.cardSizedKinds.kinds);

// A card whose text names a token no effect fills carries the old tile's chip at the meta's end.
function metaNode(entry)
{
    const separator = StudioText('workspaceGallery.meta.classSeparator');
    const text = entry.metaOnly
        ? entry.meta
        : `${entry.cls}${separator}${entry.meta}`;
    const meta = El(DomTag.Div, classes.meta, text);
    meta.title = text;
    if (entry.kind === kinds.card && HasStaleText(entry.def))
    {
        const chip = El(DomTag.Span, classes.staleChip, StudioText('cardsTab.textWarnings.chip'));
        chip.title = StudioText('cardsTab.textWarnings.chipTip');
        meta.append(chip);
    }
    return meta;
}

function captionNodes(entry, view)
{
    const name = El(DomTag.Div, classes.name);
    name.append(Highlight(entry.name, view.query));
    return [
        name,
        metaNode(entry),
    ];
}

function activeNodes(entry)
{
    const chip = ActiveBadge(entry);
    return chip
        ? [chip]
        : [];
}

function renderCardTile(entry, view)
{
    const shapeClasses = CARD_SIZED_KINDS.has(entry.kind)
        ? [classes.cardShape]
        : [];
    const tile = TileShell(entry, view, shapeClasses);
    tile.append(
        ArtNode(entry),
        KindBadge(entry),
        ...activeNodes(entry),
        CheckBox(entry, view),
        MoreButton(entry, tile),
        ...captionNodes(entry, view),
    );
    return tile;
}

const RENDERERS = {
    [views.cards]: renderCardTile,
    [views.boxes]: RenderBoxTile,
    [views.list]: RenderListRow,
};

/**
 * The tile of one row. view: { display, columns, query, flashId, isChecked(row), isCurrent(row) }
 * with display one of the three views. A tile takes part in Studio's tile drag and drop through
 * the data attributes MarkTile sets.
 */
export function RenderTile(entry, view)
{
    const render = RENDERERS[view.display] ?? renderCardTile;
    return render(entry, view);
}
