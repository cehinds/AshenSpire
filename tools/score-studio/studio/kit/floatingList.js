// Floats a dropdown list over every panel: section overflow cannot clip it, and it follows its
// anchor while the page scrolls.
import config from './floatingList.json' with { type: 'json' };
import {
    LowerFromTopLayer,
    RaiseToTopLayer,
} from './topLayer.js';

const LISTENER_OPTIONS = {
    capture: true,
    passive: true,
};

function px(value)
{
    return Math.round(value) + config.pixelUnit;
}

function place(list, anchor)
{
    const box = anchor.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - box.bottom - config.gapPx - config.edgeMarginPx;
    const spaceAbove = box.top - config.gapPx - config.edgeMarginPx;
    const listHeight = list.scrollHeight;
    const opensUp = listHeight > spaceBelow && spaceAbove > spaceBelow;
    const room = opensUp
        ? spaceAbove
        : spaceBelow;
    const height = Math.min(listHeight, room);
    const top = opensUp
        ? box.top - config.gapPx - height
        : box.bottom + config.gapPx;
    Object.assign(list.style, {
        position: config.fixedPosition,
        left: px(box.left),
        top: px(top),
        right: config.autoValue,
        width: px(box.width),
        maxHeight: px(room),
        zIndex: config.zIndex,
    });
}

// An anchor with no box sits in a hidden pane, a closed section or a removed subtree.
function anchorShown(anchor)
{
    return anchor.isConnected && anchor.getClientRects().length > 0;
}

/**
 * Pins `list` to `anchor` until the returned release function runs or the anchor is removed or
 * hidden; then `onLost` runs, so the owner can close the list rather than leave it floating.
 */
export function FloatList(list, anchor, onLost = () => undefined)
{
    const resizeWatch = new ResizeObserver(() => follow());
    const release = () =>
    {
        resizeWatch.disconnect();
        LowerFromTopLayer(list);
        window.removeEventListener(config.events.scroll, follow, LISTENER_OPTIONS);
        window.removeEventListener(config.events.resize, follow, LISTENER_OPTIONS);
    };
    function follow()
    {
        if (!anchorShown(anchor))
        {
            release();
            onLost();
            return;
        }
        place(list, anchor);
    }
    RaiseToTopLayer(list);
    follow();
    resizeWatch.observe(list);
    resizeWatch.observe(anchor);
    window.addEventListener(config.events.scroll, follow, LISTENER_OPTIONS);
    window.addEventListener(config.events.resize, follow, LISTENER_OPTIONS);
    return release;
}
