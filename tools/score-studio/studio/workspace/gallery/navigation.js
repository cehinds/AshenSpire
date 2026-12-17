// One tab stop in the visible collection. The cursor can move without inspecting a new object.
import gallery from '../config/galleryConfig.js';
import input from '../config/galleryInput.json' with { type: 'json' };
import { SelectionOf, SetSelectionRange } from '../../gallerySelection.js';
import { DomAttr, DomEvent, KeyName } from '../../kit/dom.js';
import { MarkFocusKey } from '../kit/menu.js';

const {
    classes,
    selectors,
} = gallery;
let cursor;
let anchor;
let scheduled = false;
let restoreFocus = false;
let extending;

function keyOf(tile)
{
    return [tile.dataset.tileKind, tile.dataset.key].join(gallery.keep.keySeparator);
}

/**
 * Exclude inactive views and hidden docks.
 * @returns {HTMLElement[]} Visible tiles in display order.
 */
export function VisibleTiles()
{
    return [...document.querySelectorAll(selectors.workspaceTile)].filter(tile => tile.offsetWidth);
}

function setCursor(next)
{
    if (cursor && cursor !== next)
    {
        cursor.tabIndex = -1;
    }
    cursor = next;
    if (cursor)
    {
        cursor.tabIndex = 0;
    }
}

/**
 * Move the one tab stop and keyboard focus.
 * @param {HTMLElement} tile Target object.
 */
export function FocusTile(tile)
{
    setCursor(tile);
    tile.focus({ preventScroll: true });
    tile.scrollIntoView(input.scroll);
}

function resolveCursor()
{
    scheduled = false;
    const tiles = VisibleTiles();
    const next = tiles.find(tile => cursor && keyOf(tile) === keyOf(cursor))
        ?? tiles.find(tile => tile.classList.contains(classes.current))
        ?? tiles[0];
    setCursor(next);
    if (next && restoreFocus && document.activeElement === document.body)
    {
        FocusTile(next);
    }
    restoreFocus = false;
}

/** Call before replacing tiles. All sections of a render share one reconciliation. */
export function PreserveCursor()
{
    restoreFocus ||= Boolean(cursor && document.activeElement === cursor);
    if (!scheduled)
    {
        scheduled = true;
        queueMicrotask(resolveCursor);
    }
}

/**
 * Start a new range.
 * @param {HTMLElement} tile Anchor of the range.
 */
export function RangeStart(tile)
{
    anchor = keyOf(tile);
    extending = null;
}

/**
 * Register the cursor and accessible selection state.
 * @param {HTMLElement} tile Newly created gallery node.
 * @param {object} entry Record shown on this node.
 */
export function BindCursor(tile, entry)
{
    tile.tabIndex = -1;
    tile.setAttribute(DomAttr.role, input.role);
    tile.setAttribute(DomAttr.ariaLabel, entry.name || entry.id);
    tile.setAttribute(DomAttr.ariaPressed, String(tile.classList.contains(classes.selected)));
    MarkFocusKey(tile, keyOf(tile));
    tile.addEventListener(DomEvent.Focus, () => setCursor(tile));
}

/**
 * Toggle selection independently of the inspected object.
 * @param {HTMLElement} tile Target object.
 */
export function ToggleTile(tile)
{
    RangeStart(tile);
    const { tileKind, key } = tile.dataset;
    const provider = SelectionOf(tileKind);
    provider.setSelected(key, !provider.isSelected(key));
}

/**
 * Only undo marks added by this gesture when the range shrinks.
 * @param {HTMLElement} tile End of the inclusive range.
 * @param {HTMLElement[]} tiles Gallery order before the gesture.
 */
export function MarkRange(tile, tiles = VisibleTiles())
{
    const kind = tile.dataset.tileKind;
    const rows = tiles.filter(node => node.dataset.tileKind === kind);
    let start = rows.findIndex(node => keyOf(node) === anchor);
    if (start < 0)
    {
        start = rows.findIndex(node => node.classList.contains(classes.current));
        start = start < 0
            ? rows.indexOf(tile)
            : start;
        RangeStart(rows[start]);
    }
    const end = rows.indexOf(tile);
    extending ??= new Set(SelectionOf(kind).selectedIds());
    const target = new Set(extending);
    const current = new Set(SelectionOf(kind).selectedIds());
    rows.slice(Math.min(start, end), Math.max(start, end) + 1)
        .forEach(node => target.add(node.dataset.key));
    SetSelectionRange(
        kind,
        [...target].filter(id => !current.has(id)),
        [...current].filter(id => !target.has(id)),
    );
}

// Pick the nearest column in the adjacent rendered row, even after resizing.
function vertical(
    tiles,
    index,
    step,
)
{
    const origin = tiles[index].getBoundingClientRect();
    let best;
    let distance = Infinity;
    let row;
    for (let at = index + step; tiles[at]; at += step)
    {
        const rect = tiles[at].getBoundingClientRect();
        if (rect.top < origin.bottom && origin.top < rect.bottom)
        {
            continue;
        }
        row ??= rect.top;
        if (rect.top !== row)
        {
            break;
        }
        const delta = Math.abs(rect.left + rect.right - origin.left - origin.right);
        if (delta < distance)
        {
            distance = delta;
            best = tiles[at];
        }
    }
    return best;
}

const moves = {
    [KeyName.Home]: tiles => tiles[0],
    [KeyName.End]: tiles => tiles.at(-1),
    [KeyName.ArrowLeft]: (tiles, index) => tiles[index - 1],
    [KeyName.ArrowRight]: (tiles, index) => tiles[index + 1],
    [KeyName.ArrowUp]: (tiles, index) =>
        vertical(
            tiles,
            index,
            -1,
        ),
    [KeyName.ArrowDown]: (tiles, index) =>
        vertical(
            tiles,
            index,
            1,
        ),
};

/**
 * Move according to the current layout.
 * @param {KeyboardEvent} event Key from a focused tile.
 * @param {HTMLElement} tile Origin of the move.
 * @returns {boolean} Whether this key is a navigation command.
 */
export function NavigateTiles(event, tile)
{
    if (!Object.hasOwn(moves, event.key))
    {
        return false;
    }
    const tiles = VisibleTiles();
    const next = moves[event.key](tiles, tiles.indexOf(tile));
    if (next)
    {
        if (event.shiftKey)
        {
            anchor ??= keyOf(tile);
            MarkRange(next, tiles);
        }
        else
        {
            RangeStart(next);
        }
        FocusTile(next);
    }
    return true;
}
