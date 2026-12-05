// The List view: a head row and one dense row per entry, with the columns config gives each kind.
// A row has no art; its check box and menu button show on hover as on the other tiles.
import gallery from '../config/gallery.json' with { type: 'json' };
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El, Highlight } from '../kit/el.js';
import { ListCellText, TipOf } from './galleryInfo.js';
import { FillWhenNear } from './galleryLazy.js';
import { CheckBox, MoreButton, TileShell } from './galleryTileParts.js';
import { BoxArtFrame } from '../../boxArt/boxArtView.js';

const THUMB_PLACE = 'thumb';

const { tags } = gallery;
const { list } = galleryViews;
const LAZY_COLUMNS = new Set(list.lazyColumns);
const NUMERIC_COLUMNS = new Set(list.numeric);
const WIDTH_SEPARATOR = ' ';

function columnClasses(column, baseClass)
{
    return NUMERIC_COLUMNS.has(column)
        ? `${baseClass} ${list.classes.numeric}`
        : baseClass;
}

/** The css grid tracks of the columns, in order, for the list's width property. */
export function ListTracks(columns)
{
    return columns.map(column => list.widths[column]).join(WIDTH_SEPARATOR);
}

/** The head row of the columns. */
export function ListHead(columns)
{
    const head = El(tags.div, list.classes.head);
    columns.forEach(column =>
    {
        const text = StudioText(`workspaceGallery.listHead.${column}`);
        head.append(El(tags.span, columnClasses(column, ''), text));
    });
    return head;
}

function cellNode(entry, column, view)
{
    const node = El(tags.span, columnClasses(column, list.classes.cell));
    node.dataset.column = column;
    if (column === list.nameColumn)
    {
        node.classList.add(list.classes.name);
        if (entry.boxArt)
        {
            node.append(BoxArtFrame(entry.boxArt, THUMB_PLACE));
        }
        node.append(Highlight(entry.name, view.query));
        return node;
    }
    if (!LAZY_COLUMNS.has(column))
    {
        node.textContent = ListCellText(entry, column);
    }
    return node;
}

// The cost and effect cells wait for the row to near the viewport; the tip reads every cell.
function fillRow(tile, entry, nodes)
{
    nodes
        .filter(node => LAZY_COLUMNS.has(node.dataset.column))
        .forEach(node =>
        {
            node.textContent = ListCellText(entry, node.dataset.column);
        });
    tile.title = TipOf(nodes.map(node => node.textContent));
}

/** The List view's row of one entry; see RenderTile for the view's shape. */
export function RenderListRow(entry, view)
{
    const tile = TileShell(entry, view, [list.classes.row]);
    const nodes = view.columns.map(column => cellNode(entry, column, view));
    tile.title = entry.name;
    tile.append(
        CheckBox(entry, view),
        MoreButton(entry, tile),
        ...nodes,
    );
    FillWhenNear(tile, () => fillRow(tile, entry, nodes));
    return tile;
}
