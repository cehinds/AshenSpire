// The box of a group of card marks (the footer's, the right edge's) and the hand edits that
// change it: drag to move, drag a corner to resize. A mark may override the group; a blank
// override field inherits it.
import { FillTemplate } from './textTemplate.js';
import words from './markBoxEdit.json' with { type: 'json' };

const { keys, snap } = words;

/** True when a stored value means "inherit the group". */
export function IsInherited(value)
{
    return value === undefined
        || value === null
        || value === words.blank;
}

function rounded(value)
{
    return Math.round(value * words.decimals) / words.decimals;
}

function pick(own, inherited)
{
    return IsInherited(own)
        ? inherited
        : own;
}

/** A mark's box: the group's size and offset, each replaced by the mark's own when it sets one. */
export function ResolveMarkBox(group, override)
{
    return {
        [keys.size]: pick(override?.[keys.size], group[keys.size]),
        [keys.offsetX]: pick(override?.[keys.offsetX], group[keys.offsetX] ?? words.zero),
        [keys.offsetY]: pick(override?.[keys.offsetY], group[keys.offsetY] ?? words.zero),
    };
}

/** The value nearest a guide within the threshold, else on the grid; alt turns snapping off. */
export function SnapValue(value, guides = [], snapOff = false)
{
    if (snapOff)
    {
        return rounded(value);
    }
    const near = guides.find((guide) => Math.abs(guide - value) <= snap.thresholdCqw);
    if (near !== undefined)
    {
        return rounded(near);
    }
    return rounded(Math.round(value / snap.gridCqw) * snap.gridCqw);
}

/** The offset after a drag of this many cqw from where the drag began. */
export function OffsetAfterDrag(start, delta, options = {})
{
    const { guidesX = [], guidesY = [], snapOff = false } = options;
    return {
        [keys.offsetX]: SnapValue(start[keys.offsetX] + delta.x, guidesX, snapOff),
        [keys.offsetY]: SnapValue(start[keys.offsetY] + delta.y, guidesY, snapOff),
    };
}

/** The size after a corner drag or a Shift-scroll of this many cqw, kept within the limits. */
export function SizeAfterResize(startSize, delta, options = {})
{
    const { snapOff = false } = options;
    const wanted = SnapValue(startSize + delta, [], snapOff);
    return Math.min(snap.maxSizeCqw, Math.max(snap.minSizeCqw, wanted));
}

// What a mark inherits: the group's box, or the adapter's own when marks do not follow the
// group's offset (the right edge moves as a whole by its placement).
function referenceBox(adapter, markId)
{
    return IsInherited(markId)
        ? adapter.groupBox()
        : (adapter.markGroupBox?.() ?? adapter.groupBox());
}

function groupGuides(group)
{
    return {
        guidesX: [
            group[keys.offsetX] ?? words.zero,
            words.zero,
        ],
        guidesY: [
            group[keys.offsetY] ?? words.zero,
            words.zero,
        ],
    };
}

// A mark's value that lands on the group's own value is stored blank, so it keeps inheriting.
function inheritWhenSame(values, group)
{
    return Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
            key,
            value === group[key]
                ? words.blank
                : value,
        ]),
    );
}

function write(adapter, markId, values)
{
    if (IsInherited(markId))
    {
        adapter.writeGroup(values);
        return;
    }
    adapter.writeOverride(markId, inheritWhenSame(values, referenceBox(adapter, markId)));
}

/** Moves a group (markId blank) or one mark by a drag of delta cqw from where it began. */
export function ApplyDrag(adapter, markId, start, delta, options = {})
{
    const guides = groupGuides(referenceBox(adapter, markId));
    const offsets = OffsetAfterDrag(start, delta, {
        ...guides,
        ...options,
    });
    write(adapter, markId, offsets);
    return offsets;
}

/** Resizes a group or one mark: delta cqw added to the size it had when the resize began. */
export function ApplyResize(adapter, markId, startSize, delta, options = {})
{
    const size = { [keys.size]: SizeAfterResize(startSize, delta, options) };
    write(adapter, markId, size);
    return size;
}

/** The CSS declarations that give one mark its resolved size and offset. */
export function MarkBoxDeclarations(box, sizeProperty, unit)
{
    const translate = FillTemplate(
        words.translate,
        {
            x: box[keys.offsetX],
            y: box[keys.offsetY],
        },
    );
    const size = FillTemplate(
        words.declaration,
        {
            name: sizeProperty,
            value: box[keys.size],
            unit,
        },
    );
    return [
        size,
        translate,
    ];
}

/** Names of the box fields, for callers that read or write them. */
export const MarkBoxKeys = Object.freeze({ ...keys });
