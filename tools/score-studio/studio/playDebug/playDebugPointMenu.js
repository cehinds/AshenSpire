// Opens the workspace's one menu at a point on the page, as a right-click menu does.
import { AnchorMenu, ShowMenu } from '../workspace/kit/menu.js';

const NO_BOX = 0;
const NO_ATTRIBUTE = null;
const NO_CLASS_CHANGE = () => undefined;
const NO_TEXT = '';

// A zero-size box where the pointer was, with what the menu asks of an anchor.
function pointAnchor(point)
{
    const box = {
        top: point.y,
        bottom: point.y,
        left: point.x,
        right: point.x,
        width: NO_BOX,
        height: NO_BOX,
    };
    return {
        id: NO_TEXT,
        isConnected: true,
        textContent: NO_TEXT,
        classList: {
            add: NO_CLASS_CHANGE,
            remove: NO_CLASS_CHANGE,
        },
        getAttribute: () => NO_ATTRIBUTE,
        getBoundingClientRect: () => box,
    };
}

/** Shows `entries` (the menu's entry shapes) with their top-left at { x, y } on the page. */
export function ShowMenuAt(point, entries)
{
    const anchor = pointAnchor(point);
    ShowMenu(anchor, entries);
    AnchorMenu(anchor);
}
