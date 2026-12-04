// The sizing rules of split panes (config/partitions.json), pure: a part's width, the grid
// template of the parts that show, and the width a drag at the border gives a part.
import partitions from '../config/partitions.json' with { type: 'json' };
import { GetPartSize } from './panelsSectionsModel.js';

const PIXEL_UNIT = 'px';
const TEMPLATE_SEPARATOR = ' ';

/** The host's partition: { body, parts }, or null when the pane is not split. */
export function PartitionOf(host)
{
    return partitions.hosts[host] || null;
}

/** The pane ids that are split into parts. */
export function PartitionHosts()
{
    return Object.keys(partitions.hosts);
}

/** One part of a host by its id, or null. */
export function PartOf(host, partId)
{
    return PartitionOf(host)?.parts.find((part) => part.id === partId) || null;
}

/** The key a part's width is stored under. */
export function PartSizeKey(host, part)
{
    return host + partitions.keySeparator + part.id;
}

/** A part's width in px: the one dragged to, or its starting width. */
export function PartWidth(host, part)
{
    return GetPartSize(PartSizeKey(host, part)) || part.size;
}

/** The grid template of the parts that show; a growing part takes what is left. */
export function PartTemplate(host, shownParts)
{
    return shownParts
        .map((part) => part.grow
            ? partitions.growWidth
            : `${PartWidth(host, part)}${PIXEL_UNIT}`)
        .join(TEMPLATE_SEPARATOR);
}

/** A dragged width held to the part's limits, in whole px. */
export function ClampPartWidth(part, raw)
{
    return Math.round(Math.min(part.max, Math.max(part.min, raw)));
}

/** Of two neighbours, the part a border drag resizes: the fixed one, never the growing one. */
export function ResizedSide(leftPart, rightPart)
{
    return leftPart.grow
        ? rightPart
        : leftPart;
}

/** The width a pointer gives the part: from its left edge, or from its right edge. */
export function DraggedWidth(pointer, box, fromLeft, zoom)
{
    return fromLeft
        ? (pointer - box.left) / zoom
        : (box.right - pointer) / zoom;
}
