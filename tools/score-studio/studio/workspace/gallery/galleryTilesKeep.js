// Redraws the Cards view without throwing its tiles away. A tile is kept while its row is the
// same, its selection shown by classes; a changed row gets a new tile that replaces the old one
// once its images are decoded; rows gone are removed. A section's first draw and any change of
// view build every tile, as a redraw used to.
import { DomAttr } from '../../kit/dom.js';
import { PreserveCursor } from './navigation.js';
import gallery from '../config/galleryConfig.js';
import { StageDecoded } from '../cardPreview/cardPreviewFaces.js';
import { FaceFor } from './galleryFaces.js';

const { classes, keep, faceKinds } = gallery;
const FACE_KINDS = new Set(faceKinds);
const holders = new WeakMap();

function rowSignature(entry)
{
    try
    {
        return JSON.stringify(entry);
    }
    catch
    {
        return String(Math.random());
    }
}

function viewSignature(view)
{
    return JSON.stringify([view.display, view.columns, view.query]);
}

function rowKey(entry)
{
    return [entry.kind, entry.id].join(keep.keySeparator);
}

function markState(
    tile,
    entry,
    view,
)
{
    tile.setAttribute(DomAttr.ariaPressed, String(view.isChecked(entry)));
    tile.classList.toggle(classes.selected, view.isChecked(entry));
    tile.classList.toggle(classes.current, view.isCurrent(entry));
    tile.classList.toggle(classes.justAdded, view.flashId === entry.id);
    const check = tile.querySelector(keep.checkSelector);
    if (check)
    {
        check.checked = view.isChecked(entry);
    }
}

function needsDecode(tile)
{
    return [...tile.querySelectorAll(keep.imageTag)].some((picture) => !picture.complete);
}

// The new tile takes the old one's place; with images still loading it waits for their decode.
async function swapWhenReady(
    holderState,
    record,
    next,
    entry,
    view,
)
{
    const token = ++record.token;
    if (needsDecode(next))
    {
        await StageDecoded(next);
    }
    if (token !== record.token || holderState.records.get(record.key) !== record)
    {
        return;
    }
    markState(
        next,
        entry,
        view,
    );
    PreserveCursor();
    record.tile.replaceWith(next);
    record.tile = next;
}

// A face still waiting to be drawn is watched again, as a rebuilt tile would have done.
function watchFace(entry)
{
    if (FACE_KINDS.has(entry.kind))
    {
        FaceFor(entry);
    }
}

function reuseRecord(holderState, record, entry, view, render)
{
    watchFace(entry);
    markState(record.tile, entry, view);
    const signature = rowSignature(entry);
    if (signature !== record.signature)
    {
        record.signature = signature;
        swapWhenReady(holderState, record, render(entry, view), entry, view);
    }
    return record.tile;
}

function newRecord(entry, view, render)
{
    return {
        key: rowKey(entry),
        tile: render(entry, view),
        signature: rowSignature(entry),
        token: 0,
    };
}

/**
 * The tiles of `rows` in a holder already filled the same way: kept ones, changed ones (the old
 * tile stays until the new is ready) and new ones. Null for a first draw or a changed view; the
 * caller then builds every tile and hands them to RememberTiles.
 */
export function KeepTiles(holder, rows, view, render)
{
    const wanted = viewSignature(view);
    const holderState = holders.get(holder);
    if (!holderState || holderState.view !== wanted)
    {
        holders.set(holder, {
            view: wanted,
            records: new Map(),
        });
        return null;
    }
    const records = new Map();
    const tiles = rows.map((entry) =>
    {
        const key = rowKey(entry);
        const known = holderState.records.get(key);
        const record = known ?? newRecord(entry, view, render);
        records.set(key, record);
        return known
            ? reuseRecord(holderState, record, entry, view, render)
            : record.tile;
    });
    holderState.records = records;
    return tiles;
}

/** Remembers the tiles a full build made, so the next draw can keep them. */
export function RememberTiles(holder, rows, tiles)
{
    const holderState = holders.get(holder);
    if (!holderState)
    {
        return;
    }
    holderState.records = new Map(rows.map((entry, index) => [
        rowKey(entry),
        {
            key: rowKey(entry),
            tile: tiles[index],
            signature: rowSignature(entry),
            token: 0,
        },
    ]));
}

/** Puts the head nodes, then the tiles, in the holder in order; anything else in it goes. */
export function PlaceTiles(holder, heads, tiles)
{
    const ordered = [...heads, ...tiles];
    const wanted = new Set(ordered);
    [...holder.children]
        .filter((child) => !wanted.has(child))
        .forEach((child) => child.remove());
    ordered.forEach((node, index) =>
    {
        if (holder.children[index] !== node)
        {
            holder.insertBefore(node, holder.children[index] ?? null);
        }
    });
}

/** Lets go of a holder's kept tiles, as when it is filled in another view. */
export function ForgetKept(holder)
{
    holders.delete(holder);
}
