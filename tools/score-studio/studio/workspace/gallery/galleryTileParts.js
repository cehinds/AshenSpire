// The parts every gallery view builds a tile from: the tile itself with its selection, drag and
// menu hooks, the check box, the three-dot button, the kind chip and a face or preview.
import gallery from '../config/galleryConfig.js';
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from '../../kit/dom.js';
import { MarkTile } from '../../kit/tileActions.js';
import { SelectionOf } from '../../gallerySelection.js';
import { MenuButton } from '../kit/components.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';
import {
    EditEntry,
    EditEntryTab,
    OpenEntryCopy,
    SelectEntry,
    ShowEntryReferences,
} from './galleryActions.js';
import { FaceFor } from './galleryFaces.js';
import { RememberTileEntry, TileMenuEntries } from './galleryTileMenu.js';
import { BoxArtFrame } from '../../boxArt/boxArtView.js';
import {
    AttachCharacterTileFallback,
    BindTileDragPayload,
} from '../character/characterUiHelpers.js';

const CARDS_PLACE = 'cards';

const { classes, attributes, selectors, limits, faceKinds, textKeys } = gallery;
const FACE_KINDS = new Set(faceKinds);
const SELECT_KEYS = new Set([KeyName.Enter, KeyName.Space]);
const TAB_STOP = 0;

function tileClassNames(entry, view, extraClasses)
{
    const names = [classes.tile, ...extraClasses];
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
    return names.join(' ');
}

function bindSelect(tile, entry)
{
    tile.addEventListener(DomEvent.Click, event =>
    {
        if (event.target.closest(selectors.tileControls))
        {
            return;
        }
        if (event.altKey)
        {
            ShowEntryReferences(entry, tile);
            return;
        }
        SelectEntry(entry);
    });
    // Prevent Windows autoscroll from consuming the middle click before auxclick fires.
    const copyGesture = event => event.button === gallery.gesture.middle
        && !event.target.closest(selectors.tileControls);
    tile.addEventListener(DomEvent.MouseDown, event =>
    {
        if (copyGesture(event))
        {
            event.preventDefault();
        }
    });
    tile.addEventListener(DomEvent.AuxClick, event =>
    {
        if (copyGesture(event))
        {
            event.preventDefault();
            OpenEntryCopy(entry);
        }
    });
    tile.addEventListener(DomEvent.DoubleClick, event =>
    {
        if (!event.altKey && !event.target.closest(selectors.tileControls))
        {
            EditEntryTab(entry);
        }
    });
    tile.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.target === tile && SELECT_KEYS.has(event.key))
        {
            event.preventDefault();
            (event.key === KeyName.Enter ? EditEntry : SelectEntry)(entry);
        }
    });
}

/**
 * An empty tile of one row, with its selection state, drag marks, menu entry and select keys.
 * view: { isChecked(row), isCurrent(row), flashId }. extraClasses: the view's own tile classes.
 */
export function TileShell(entry, view, extraClasses = [])
{
    const tile = El(DomTag.Div, tileClassNames(entry, view, extraClasses));
    tile.tabIndex = TAB_STOP;
    tile.dataset[attributes.key] = entry.id;
    tile.title = gallery.gesture.tip;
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
    BindTileDragPayload(tile, entry);
    return tile;
}

/** The select box of a tile, ticked as the selection has it. */
export function CheckBox(entry, view)
{
    const check = El(DomTag.Input, classes.check);
    check.type = InputType.checkbox;
    check.checked = view.isChecked(entry);
    check.setAttribute(
        DomAttr.ariaLabel,
        StudioText('workspaceGallery.tile.selectLabel', { name: entry.name }),
    );
    check.addEventListener(DomEvent.Change, () =>
    {
        SelectionOf(entry.kind).setSelected(entry.id, check.checked);
    });
    return check;
}

/** The three-dot button that opens the tile's menu. */
export function MoreButton(entry, tile)
{
    const more = MenuButton(classes.more);
    more.setAttribute(
        DomAttr.ariaLabel,
        StudioText('workspaceGallery.tile.actionsLabel', { name: entry.name }),
    );
    BindMenu(more, () => TileMenuEntries(entry, tile));
    return more;
}

/** The kind chip of a tile; a row may say its own word and an extra class (an enemy's). */
export function KindBadge(entry)
{
    const badge = [classes.badge, entry.kind, entry.badgeClass].filter(Boolean).join(' ');
    const word = entry.badgeText ?? StudioText(`workspaceGallery.badge.${entry.kind}`);
    return El(DomTag.Span, badge, word);
}

/** The chip of a tile whose record is the active one (the deck list in use), else null. */
export function ActiveBadge(entry)
{
    if (!entry.active)
    {
        return null;
    }
    const chip = El(
        DomTag.Span,
        `${classes.badge} ${classes.activeBadge}`,
        StudioText(textKeys.activeBadge),
    );
    chip.title = StudioText(textKeys.activeBadgeTip);
    return chip;
}

function capitalised(text)
{
    return `${text[0].toUpperCase()}${text.slice(1)}`;
}

function previewNode(entry)
{
    const preview = El(DomTag.Div, classes.preview);
    const emptyKey = `${textKeys.previewEmptyPrefix}${capitalised(entry.kind)}`;
    const lines = entry.items.length
        ? entry.items
        : [StudioText(emptyKey)];
    lines.slice(0, limits.previewLines)
        .forEach(line => preview.append(El(DomTag.Span, '', line)));
    return preview;
}

/** True for the kinds whose tiles hold a real card or gear face. */
export function HasFace(entry)
{
    return FACE_KINDS.has(entry.kind);
}

function listArtNode(entry)
{
    const node = entry.boxArt
        ? BoxArtFrame(entry.boxArt, CARDS_PLACE)
        : previewNode(entry);
    AttachCharacterTileFallback(node, entry);
    return node;
}

/** The art of a card or gear row (its face), or a loadout's or deck's box art or preview lines. */
export function ArtNode(entry)
{
    return HasFace(entry)
        ? FaceFor(entry)
        : listArtNode(entry);
}
