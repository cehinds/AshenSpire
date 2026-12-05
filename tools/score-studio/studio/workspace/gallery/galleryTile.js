// One gallery tile, the mockup's renderTile: art or preview, kind chip, check box, three-dot
// menu button, name and subtitle, plus the cells the table display shows. Cards and equipment
// hold a real face and take the card shape.
import gallery from '../config/gallery.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { MarkTile } from '../../kit/tileActions.js';
import { HasStaleText } from '../../cardText.js';
import { SelectionOf } from '../../gallerySelection.js';
import { MenuButton } from '../kit/components.js';
import { El, Highlight } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import { SelectEntry } from './galleryActions.js';
import { FaceFor } from './galleryFaces.js';
import { RememberTileEntry, TileMenuEntries } from './galleryTileMenu.js';

const { classes, tags, attributes, selectors, kinds, limits, faceKinds } = gallery;
const FACE_KINDS = new Set(faceKinds);
const CARD_SIZED_KINDS = new Set(gallery.cardSizedKinds.kinds);
const SELECT_KEYS = new Set([KeyName.Enter, KeyName.Space]);
const TAB_STOP = 0;

function tileClassNames(entry, view)
{
    const names = [classes.tile];
    if (view.isChecked(entry))
    {
        names.push(classes.selected);
    }
    if (view.isCurrent(entry))
    {
        names.push(classes.current);
    }
    if (view.flashId === entry.id)
    {
        names.push(classes.justAdded);
    }
    if (CARD_SIZED_KINDS.has(entry.kind))
    {
        names.push(classes.cardShape);
    }
    return names.join(' ');
}

function previewNode(entry)
{
    const preview = El(tags.div, classes.preview);
    const emptyKey = entry.kind === kinds.deck
        ? 'workspaceGallery.preview.emptyDeck'
        : 'workspaceGallery.preview.emptyLoadout';
    const lines = entry.items.length
        ? entry.items
        : [StudioText(emptyKey)];
    lines.slice(0, limits.previewLines)
        .forEach(line => preview.append(El(tags.span, '', line)));
    return preview;
}

function artNode(entry)
{
    return FACE_KINDS.has(entry.kind)
        ? FaceFor(entry)
        : previewNode(entry);
}

function checkBox(entry)
{
    const check = El(tags.input, classes.check);
    check.type = attributes.checkboxType;
    check.setAttribute(
        attributes.ariaLabel,
        StudioText('workspaceGallery.tile.selectLabel', { name: entry.name }),
    );
    check.addEventListener(DomEvent.Change, () =>
    {
        SelectionOf(entry.kind).setSelected(entry.id, check.checked);
    });
    return check;
}

function moreButton(entry, tile)
{
    const more = MenuButton(classes.more);
    more.setAttribute(
        attributes.ariaLabel,
        StudioText('workspaceGallery.tile.actionsLabel', { name: entry.name }),
    );
    BindMenu(more, () => TileMenuEntries(entry, tile), true);
    return more;
}

function detailOf(entry)
{
    return entry.meta.split(gallery.cpSeparator)[0];
}

// A card whose text names a token no effect fills carries the old tile's chip at the meta's end.
function metaNode(entry)
{
    const separator = StudioText('workspaceGallery.meta.classSeparator');
    const meta = El(tags.div, classes.meta, `${entry.cls}${separator}${entry.meta}`);
    if (entry.kind === kinds.card && HasStaleText(entry.def))
    {
        const chip = El(tags.span, classes.staleChip, StudioText('cardsTab.textWarnings.chip'));
        chip.title = StudioText('cardsTab.textWarnings.chipTip');
        meta.append(chip);
    }
    return meta;
}

function captionNodes(entry, view)
{
    const name = El(tags.div, classes.name);
    name.append(Highlight(entry.name, view.query));
    const cp = entry.cp
        ? String(entry.cp)
        : StudioText('workspaceGallery.tile.cpNone');
    return [
        name,
        metaNode(entry),
        El(tags.span, `${classes.cell} ${classes.cellClass}`, entry.cls),
        El(tags.span, `${classes.cell} ${classes.cellDetail}`, detailOf(entry)),
        El(tags.span, `${classes.cell} ${classes.cellCp}`, cp),
    ];
}

function bindSelect(tile, entry)
{
    tile.addEventListener(DomEvent.Click, event =>
    {
        if (event.target.closest(selectors.tileControls))
        {
            return;
        }
        SelectEntry(entry);
    });
    tile.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.target === tile && SELECT_KEYS.has(event.key))
        {
            event.preventDefault();
            SelectEntry(entry);
        }
    });
}

/**
 * The tile of one row. view: { query, flashId, isChecked(row), isCurrent(row) }. A tile takes part
 * in Studio's tile drag and drop through the data attributes MarkTile sets.
 */
export function RenderTile(entry, view)
{
    const tile = El(tags.div, tileClassNames(entry, view));
    tile.tabIndex = TAB_STOP;
    tile.dataset[attributes.key] = entry.id;
    tile.title = StudioText('workspaceGallery.tile.tip');
    MarkTile(
        tile,
        {
            kind: entry.kind,
            id: entry.id,
            name: entry.name,
        },
    );
    RememberTileEntry(tile, entry);
    bindSelect(tile, entry);
    const badge = `${classes.badge} ${entry.kind}`;
    const check = checkBox(entry);
    check.checked = view.isChecked(entry);
    tile.append(
        artNode(entry),
        El(tags.span, badge, StudioText(`workspaceGallery.badge.${entry.kind}`)),
        check,
        moreButton(entry, tile),
        ...captionNodes(entry, view),
    );
    return tile;
}
