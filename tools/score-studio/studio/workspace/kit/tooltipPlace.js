// Where the workspace tooltip goes: pure maths on rectangles, no DOM. The tip sits below its
// control (above it when the control is in the lower third or there is no room below), with a gap
// so it never covers the control, and stays inside the viewport's margins.
import tooltip from '../config/tooltip.json' with { type: 'json' };

const { sides } = tooltip;
const HALF = 2;
const ONE = 1;
const NONE = 0;

function clamp(value, low, high)
{
    return Math.max(low, Math.min(value, Math.max(low, high)));
}

function roomBelow(anchor, viewport, settings)
{
    return viewport.height - settings.marginPx - anchor.bottom - settings.offsetPx;
}

function roomAbove(anchor, settings)
{
    return anchor.top - settings.marginPx - settings.offsetPx;
}

/** True when the control's centre is in the bottom share of the viewport that gets tips above. */
export function IsInLowerThird(anchor, viewport, settings)
{
    const centre = (anchor.top + anchor.bottom) / HALF;
    return centre >= viewport.height * (ONE - settings.lowerThirdFraction);
}

/** The side with room: the preferred one, then the other, then whichever has more space. */
export function ChooseSide(anchor, tipSize, viewport, settings)
{
    const below = roomBelow(anchor, viewport, settings);
    const above = roomAbove(anchor, settings);
    const preferAbove = IsInLowerThird(anchor, viewport, settings);
    const fitsBelow = below >= tipSize.height;
    const fitsAbove = above >= tipSize.height;
    if (preferAbove && fitsAbove)
    {
        return sides.above;
    }
    if (!preferAbove && fitsBelow)
    {
        return sides.below;
    }
    if (fitsAbove)
    {
        return sides.above;
    }
    if (fitsBelow)
    {
        return sides.below;
    }
    return above > below
        ? sides.above
        : sides.below;
}

/** The tip's top left for a control: { left, top, side }, centred on the control and clamped. */
export function PlaceTip(anchor, tipSize, viewport, settings)
{
    const side = ChooseSide(anchor, tipSize, viewport, settings);
    const centre = (anchor.left + anchor.right) / HALF;
    const left = clamp(
        centre - tipSize.width / HALF,
        settings.marginPx,
        viewport.width - settings.marginPx - tipSize.width,
    );
    const topWanted = side === sides.above
        ? anchor.top - settings.offsetPx - tipSize.height
        : anchor.bottom + settings.offsetPx;
    const top = clamp(
        topWanted,
        settings.marginPx,
        viewport.height - settings.marginPx - tipSize.height,
    );
    return {
        left,
        top,
        side,
    };
}

/** The tip of a menu entry goes beside the menu, level with the entry, so it covers no entry. */
export function PlaceBesideMenu(anchor, menuBox, tipSize, viewport, settings)
{
    const rightRoom = viewport.width - settings.marginPx - menuBox.right - settings.offsetPx;
    const side = rightRoom >= tipSize.width
        ? sides.right
        : sides.left;
    const leftWanted = side === sides.right
        ? menuBox.right + settings.offsetPx
        : menuBox.left - settings.offsetPx - tipSize.width;
    const centre = (anchor.top + anchor.bottom) / HALF;
    return {
        left: clamp(
            leftWanted,
            settings.marginPx,
            viewport.width - settings.marginPx - tipSize.width,
        ),
        top: clamp(
            centre - tipSize.height / HALF,
            settings.marginPx,
            viewport.height - settings.marginPx - tipSize.height,
        ),
        side,
    };
}

/** True when the placed tip overlaps the control (only when neither side had room). */
export function CoversAnchor(placement, tipSize, anchor)
{
    const overlapWidth = Math.min(placement.left + tipSize.width, anchor.right)
        - Math.max(placement.left, anchor.left);
    const overlapHeight = Math.min(placement.top + tipSize.height, anchor.bottom)
        - Math.max(placement.top, anchor.top);
    return overlapWidth > NONE && overlapHeight > NONE;
}
