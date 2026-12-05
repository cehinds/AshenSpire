// The List view: a head row and one dense row per entry, with the columns config gives each kind.
// A row has no art; its check box and menu button show on hover as on the other tiles.
import gallery from '../config/gallery.json' with { type: 'json' };
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El, Highlight } from '../kit/el.js';
import { BoxInfo, ListCellsOf } from './galleryInfo.js';
import { CheckBox, MoreButton, TileShell } from './galleryTileParts.js';

const { tags } = gallery;
const { list } = galleryViews;
const ROW_CLASS = 'list-row';
const NAME_COLUMN = 'name';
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

function cellNode(cell, view)
{
    const node = El(tags.span, columnClasses(cell.column, list.classes.cell));
    if (cell.column === NAME_COLUMN)
    {
        node.classList.add(list.classes.name);
        node.append(Highlight(cell.text, view.query));
        return node;
    }
    node.textContent = cell.text;
    return node;
}

/** The List view's row of one entry; see RenderTile for the view's shape. */
export function RenderListRow(entry, view)
{
    const tile = TileShell(entry, view, [ROW_CLASS]);
    tile.title = BoxInfo(entry).tip;
    tile.append(
        CheckBox(entry, view),
        MoreButton(entry, tile),
        ...ListCellsOf(entry, view.columns).map(cell => cellNode(cell, view)),
    );
    return tile;
}
