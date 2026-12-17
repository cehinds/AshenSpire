// Where a dropdown goes: under its anchor, never over it. Pure, so any popover can use it.
import kit from '../config/kit.json' with { type: 'json' };

const { menu } = kit;

function edgeOf(input)
{
    return input.edgePx ?? menu.edgePx;
}

// The room under the anchor, in frame pixels, down to the frame's bottom edge.
function roomBelowAnchor(input)
{
    const { anchorBox, hostBox, zoom } = input;
    const anchorBottom = (anchorBox.bottom - hostBox.top) / zoom;
    return hostBox.height / zoom - anchorBottom - menu.gapPx - edgeOf(input);
}

// The room above the anchor, in frame pixels, up to the frame's top edge.
function roomAboveAnchor(input)
{
    const { anchorBox, hostBox, zoom } = input;
    const anchorTop = (anchorBox.top - hostBox.top) / zoom;
    return anchorTop - menu.gapPx - edgeOf(input);
}

// Under the anchor and scrolling when short of room; wholly above it only when the menu does not
// fit below and the room there is cramped. Below, the cap is the room, so a menu that grows keeps
// filling it. Above, the cap is the opened height, so growth never runs down over the anchor.
function verticalPlace(input)
{
    const { anchorBox, hostBox, zoom, menuSize } = input;
    const roomBelow = roomBelowAnchor(input);
    const roomAbove = roomAboveAnchor(input);
    const below = (anchorBox.bottom - hostBox.top) / zoom + menu.gapPx;
    const cramped = roomBelow < menu.minRoomBelowPx && menuSize.height > roomBelow;
    if (!cramped || roomAbove <= roomBelow)
    {
        return {
            top: below,
            maxHeight: Math.max(roomBelow, 0),
        };
    }
    const height = Math.min(menuSize.height, roomAbove);
    return {
        top: (anchorBox.top - hostBox.top) / zoom - menu.gapPx - height,
        maxHeight: height,
    };
}

// Left edge on the anchor's; right-aligned to it when that would run off the frame.
function horizontalPlace(input)
{
    const { anchorBox, hostBox, zoom, menuSize } = input;
    const edge = edgeOf(input);
    const rightLimit = hostBox.width / zoom - menuSize.width - edge;
    const anchorLeft = (anchorBox.left - hostBox.left) / zoom;
    const anchorRight = (anchorBox.right - hostBox.left) / zoom;
    const left = anchorLeft > rightLimit
        ? anchorRight - menuSize.width
        : anchorLeft;
    return Math.max(edge, Math.min(left, rightLimit));
}

/** Where a menu goes in frame pixels: { top, left, maxHeight }; input.edgePx overrides the edge. */
export function MenuPosition(input)
{
    return {
        ...verticalPlace(input),
        left: horizontalPlace(input),
    };
}
