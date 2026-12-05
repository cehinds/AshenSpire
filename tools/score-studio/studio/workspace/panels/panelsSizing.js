// Sizes: the CSS size of each dock, where a dragged dock edge snaps, and how a stack splitter
// shares space between two panes. Pure: the zone fit and the folded test are passed in.
import {
    ONE,
    Zones,
    ZoneFitConfig,
    ZERO,
} from './panelsShared.js';
import { WholeDockHidden, ZoneAllFolded } from './panelsQueries.js';

const { percentScale, flexRounding, stackFit } = ZoneFitConfig;
const PIXEL_UNIT = 'px';
const EMPTY_SIZE = `${ZERO}${PIXEL_UNIT}`;

function px(value)
{
    return `${value}${PIXEL_UNIT}`;
}

function percent(share)
{
    return `${Math.round(share * percentScale)}%`;
}

/** A dragged side dock may grow to the drag clamp; one nobody sized stays fitted. */
function sideShareCap(panels, zone, zoneFit)
{
    const userSized = Boolean(panels.userSized && panels.userSized[zone]);
    return userSized
        ? zoneFit.maxShare
        : zoneFit.sideMaxShare;
}

/** The CSS size of a dock: 0 when empty, a strip when folded, else its size plus any strip. */
export function ZoneSizeCss(panels, zone, zoneFit, isFolded)
{
    const hiddenAlone = panels.paneHidden[zone].length;
    if (!panels.zones[zone].length && !hiddenAlone)
    {
        return EMPTY_SIZE;
    }
    if (WholeDockHidden(panels, zone))
    {
        return px(zoneFit.tabStripPx);
    }
    const strip = hiddenAlone
        ? zoneFit.tabStripPx
        : ZERO;
    if (zone === Zones.bottom && ZoneAllFolded(panels, zone, isFolded))
    {
        return px(zoneFit.foldedHeadPx + strip);
    }
    if (zone === Zones.bottom)
    {
        return `calc(${percent(panels.sizes.bottom)} + ${px(strip)})`;
    }
    const cap = percent(sideShareCap(panels, zone, zoneFit));
    return `min(${px(panels.sizes[zone] + strip)}, ${cap})`;
}

/**
 * Where a dragged dock edge lands: { size, snapped, collapse, total }. The box is the body's
 * { width, height } in layout px; a size below collapseBelowPx collapses the dock.
 */
export function SnapZoneSize(zone, raw, box, zoneFit)
{
    const side = zone !== Zones.bottom;
    const total = side
        ? box.width
        : box.height;
    const clamped = Math.min(raw, total * zoneFit.maxShare);
    const snaps = side
        ? zoneFit.sideSnaps
        : zoneFit.bottomSnaps.map((share) => share * total);
    const near = snaps.find((snap) => Math.abs(snap - clamped) <= zoneFit.snapPx);
    const floor = side
        ? zoneFit.minSidePx
        : zoneFit.collapseBelowPx;
    const size = near !== undefined
        ? near
        : Math.max(clamped, floor);
    return {
        size,
        snapped: near !== undefined,
        collapse: clamped < zoneFit.collapseBelowPx,
        total,
    };
}

/** The size a settled drag stores: pixels for a side dock, a rounded share for the bottom. */
export function StoredZoneSize(zone, snap)
{
    return zone === Zones.bottom
        ? Math.round(snap.size / snap.total * percentScale) / percentScale
        : Math.round(snap.size);
}

/** Settles a drag: stores the size, and a side dock stays as dragged, not fitted. */
export function StoreZoneSize(panels, zone, snap)
{
    panels.sizes[zone] = StoredZoneSize(zone, snap);
    if (zone !== Zones.bottom)
    {
        panels.userSized = { ...panels.userSized, [zone]: true };
    }
}

/**
 * Where a splitter between two neighbours lands: the pointer's share of their joint length,
 * kept off the minimum pane size and snapped to quarters, thirds and half.
 */
export function SnapShare(position, start, total)
{
    const minShare = stackFit.minPx / total;
    const raw = Math.max(minShare, Math.min(ONE - minShare, (position - start) / total));
    const snap = stackFit.snaps.find((value) => Math.abs(value - raw) <= stackFit.snapShare);
    return snap !== undefined
        ? { share: snap, snapped: true }
        : { share: raw, snapped: false };
}

function roundedFlex(value)
{
    return Math.round(value * flexRounding) / flexRounding;
}

/** Stores a stack splitter's result: the two panes share their joint grow by the share. */
export function SetStackShare(panels, beforeId, afterId, share, grow)
{
    panels.flex[beforeId] = roundedFlex(share * grow);
    panels.flex[afterId] = roundedFlex((ONE - share) * grow);
}

/** Double-clicking a stack splitter splits the two panes evenly. */
export function SplitStackEvenly(panels, beforeId, afterId)
{
    panels.flex[beforeId] = ONE;
    panels.flex[afterId] = ONE;
}

/** Stores a well splitter's result: the pair at index - 1 and index share their total. */
export function SetWellShare(split, index, share)
{
    const pair = split.sizes[index - ONE] + split.sizes[index];
    split.sizes[index - ONE] = share * pair;
    split.sizes[index] = (ONE - share) * pair;
}

/** Double-clicking a well splitter splits the pair evenly. */
export function SplitWellEvenly(split, index)
{
    SetWellShare(split, index, stackFit.evenShare);
}
