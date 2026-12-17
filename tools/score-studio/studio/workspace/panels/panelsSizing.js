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

function otherSide(zone)
{
    return Zones.sides.find((side) => side !== zone);
}

function sideStrip(panels, zone, zoneFit)
{
    return panels.paneHidden[zone].length
        ? zoneFit.tabStripPx
        : ZERO;
}

function sideEmpty(panels, zone)
{
    return !panels.zones[zone].length && !panels.paneHidden[zone].length;
}

function cssMin(...parts)
{
    return `min(${parts.join(', ')})`;
}

function cssMax(...parts)
{
    return `max(${parts.join(', ')})`;
}

function cssCalc(first, operator, second)
{
    return `calc(${first} ${operator} ${second})`;
}

function exactPercent(share)
{
    return `${Math.round(share * percentScale * flexRounding) / flexRounding}%`;
}

function sideOpen(panels, zone)
{
    return !sideEmpty(panels, zone) && !WholeDockHidden(panels, zone);
}

/** A side dock's width in px before the centre minimum trims it: what sideBaseCss draws. */
function sideDockPx(panels, zone, total, zoneFit)
{
    if (sideEmpty(panels, zone))
    {
        return ZERO;
    }
    if (WholeDockHidden(panels, zone))
    {
        return zoneFit.tabStripPx;
    }
    const wanted = panels.sizes[zone] + sideStrip(panels, zone, zoneFit);
    return Math.min(wanted, sideShareCap(panels, zone, zoneFit) * total);
}

/** The same untrimmed width as CSS: 0 when empty, a strip when hidden, else size under cap. */
function sideBaseCss(panels, zone, zoneFit)
{
    if (sideEmpty(panels, zone))
    {
        return EMPTY_SIZE;
    }
    if (WholeDockHidden(panels, zone))
    {
        return px(zoneFit.tabStripPx);
    }
    const wanted = px(panels.sizes[zone] + sideStrip(panels, zone, zoneFit));
    return cssMin(wanted, percent(sideShareCap(panels, zone, zoneFit)));
}

/**
 * The CSS width a side dock is drawn at: its untrimmed width, cut so the centre keeps its
 * minimum. Two open docks that overflow share the room by their saved sizes.
 */
function sideSizeCss(panels, zone, zoneFit)
{
    const other = otherSide(zone);
    const base = sideBaseCss(panels, zone, zoneFit);
    if (sideEmpty(panels, other))
    {
        return base;
    }
    const room = percent(ONE - zoneFit.minCenterShare);
    const left = cssCalc(room, '-', sideBaseCss(panels, other, zoneFit));
    if (!sideOpen(panels, other))
    {
        return cssMin(base, left);
    }
    const own = panels.sizes[zone];
    const share = own / (own + panels.sizes[other]);
    const fair = exactPercent(share * (ONE - zoneFit.minCenterShare));
    return cssMin(base, cssMax(fair, left));
}

function sideRoomPx(total, zoneFit)
{
    return total * (ONE - zoneFit.minCenterShare);
}

/** What sideSizeCss draws a side dock at, in px of a body total wide. */
function renderedSidePx(panels, zone, total, zoneFit)
{
    const base = sideDockPx(panels, zone, total, zoneFit);
    const other = otherSide(zone);
    if (sideEmpty(panels, other))
    {
        return base;
    }
    const room = sideRoomPx(total, zoneFit);
    const left = room - sideDockPx(panels, other, total, zoneFit);
    if (!sideOpen(panels, other))
    {
        return Math.min(base, left);
    }
    const own = panels.sizes[zone];
    const fair = own / (own + panels.sizes[other]) * room;
    return Math.min(base, Math.max(fair, left));
}

/**
 * When a side dock grown to size would overflow the room, the open dock beside it gives way:
 * { zone, shown, size } is the width it is drawn at and the content size it keeps (the
 * strip of hidden tabs is not part of it). Null when both still fit.
 */
export function SqueezeOtherSide(panels, zone, size, total, zoneFit)
{
    const other = otherSide(zone);
    if (zone === Zones.bottom || !sideOpen(panels, other))
    {
        return null;
    }
    const room = sideRoomPx(total, zoneFit);
    if (size + sideDockPx(panels, other, total, zoneFit) <= room)
    {
        return null;
    }
    const allowed = Math.max(room - size, zoneFit.minSidePx);
    const drawn = renderedSidePx(panels, other, total, zoneFit);
    const shown = Math.min(drawn, allowed);
    return {
        zone: other,
        shown,
        size: shown - sideStrip(panels, other, zoneFit),
    };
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
    return sideSizeCss(panels, zone, zoneFit);
}

/** The widest a dragged dock may get: the drag clamp, and room left for the centre. */
function dragLimit(zone, total, zoneFit, panels)
{
    const clamp = total * zoneFit.maxShare;
    if (zone === Zones.bottom || !panels)
    {
        return clamp;
    }
    const other = otherSide(zone);
    const reserved = sideOpen(panels, other)
        ? zoneFit.minSidePx
        : sideDockPx(panels, other, total, zoneFit);
    const roomPx = sideRoomPx(total, zoneFit) - reserved;
    return Math.min(clamp, Math.max(roomPx, zoneFit.minSidePx));
}

/**
 * Where a dragged dock edge lands: { size, snapped, collapse, total }. The box is the body's
 * { width, height } in layout px; a size below collapseBelowPx collapses the dock.
 */
export function SnapZoneSize(zone, raw, box, zoneFit, panels)
{
    const side = zone !== Zones.bottom;
    const total = side
        ? box.width
        : box.height;
    const limit = dragLimit(zone, total, zoneFit, panels);
    const clamped = Math.min(raw, limit);
    const snaps = side
        ? zoneFit.sideSnaps
        : zoneFit.bottomSnaps.map((share) => share * total);
    const near = snaps.find((snap) => snap <= limit && Math.abs(snap - clamped) <= zoneFit.snapPx);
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

function markUserSized(panels, zone, size, total, zoneFit)
{
    const fittedPx = total * zoneFit.sideMaxShare;
    panels.userSized = { ...panels.userSized, [zone]: size > fittedPx };
}

/** Settles a drag: a side dock past the fitted size stays as dragged, else refits. */
export function StoreZoneSize(panels, zone, snap, zoneFit)
{
    const squeezed = SqueezeOtherSide(panels, zone, snap.size, snap.total, zoneFit);
    panels.sizes[zone] = StoredZoneSize(zone, snap);
    if (squeezed)
    {
        panels.sizes[squeezed.zone] = Math.round(squeezed.size);
        markUserSized(panels, squeezed.zone, squeezed.shown, snap.total, zoneFit);
    }
    if (zone !== Zones.bottom)
    {
        markUserSized(panels, zone, snap.size, snap.total, zoneFit);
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
