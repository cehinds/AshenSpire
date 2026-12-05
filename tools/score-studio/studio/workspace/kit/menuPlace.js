// Where a dropdown goes: under its anchor, never over it. Pure, so any popover can use it.
import kit from '../config/kit.json' with { type: 'json' };

const { menu } = kit;

// The room under the anchor, in frame pixels, down to the frame's bottom edge.
function roomBelowAnchor({ anchorBox, hostBox, zoom })
{
    const anchorBottom = (anchorBox.bottom - hostBox.top) / zoom;
    return hostBox.height / zoom - anchorBottom - menu.gapPx - menu.edgePx;
}

// The room above the anchor, in frame pixels, up to the frame's top edge.
function roomAboveAnchor({ anchorBox, hostBox, zoom })
{
    const anchorTop = (anchorBox.top - hostBox.top) / zoom;
    return anchorTop - menu.gapPx - menu.edgePx;
}

// Under the anchor and scrolling when short of room; wholly above it only when below is cramped.
function verticalPlace(input)
{
    const { anchorBox, hostBox, zoom, menuSize } = input;
    const roomBelow = roomBelowAnchor(input);
    const roomAbove = roomAboveAnchor(input);
    const below = (anchorBox.bottom - hostBox.top) / zoom + menu.gapPx;
    const flips = roomBelow < menu.minRoomBelowPx && roomAbove > roomBelow;
    if (!flips)
    {
        return {
            top: below,
            maxHeight: Math.min(menuSize.height, Math.max(roomBelow, 0)),
        };
    }
    const height = Math.min(menuSize.height, roomAbove);
    return {
        top: (anchorBox.top - hostBox.top) / zoom - menu.gapPx - height,
        maxHeight: height,
    };
}

// Left edge on the anchor's; right-aligned to it when that would run off the frame.
function horizontalPlace({ anchorBox, hostBox, zoom, menuSize })
{
    const rightLimit = hostBox.width / zoom - menuSize.width - menu.edgePx;
    const anchorLeft = (anchorBox.left - hostBox.left) / zoom;
    const anchorRight = (anchorBox.right - hostBox.left) / zoom;
    const left = anchorLeft > rightLimit
        ? anchorRight - menuSize.width
        : anchorLeft;
    return Math.max(menu.edgePx, Math.min(left, rightLimit));
}

/** Where a menu goes, in frame pixels: under its anchor, never over it; { top, left, maxHeight }. */
export function MenuPosition(input)
{
    return {
        ...verticalPlace(input),
        left: horizontalPlace(input),
    };
}
