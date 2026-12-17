// A shared lifetime for anchored menus, dropdowns and point-based context menus.
import {
    autoPlacement,
    autoUpdate,
    computePosition,
    flip,
    offset,
    shift,
    size,
} from '../../vendor/floating-ui/floating-ui.min.js';
import { DomEvent, KeyName } from './dom.js';
import config from './floatingList.json' with { type: 'json' };

export const SurfaceKinds = config.variants;

/** A trigger, surface and its detached submenus share a cancellable leave delay. */
export function DismissGroup(variant, close, delay = () => variant.leaveMs)
{
    let timer;
    function cancel()
    {
        clearTimeout(timer);
    }
    function leave(event)
    {
        cancel();
        const ms = delay();
        if (ms !== null && !event.buttons && event.pointerType !== config.touch)
        {
            timer = setTimeout(close, ms);
        }
    }
    function bind(node)
    {
        node.addEventListener(DomEvent.PointerEnter, cancel);
        node.addEventListener(DomEvent.PointerLeave, leave);
        node.addEventListener(DomEvent.KeyDown, cancel);
        return () =>
        {
            cancel();
            node.removeEventListener(DomEvent.PointerEnter, cancel);
            node.removeEventListener(DomEvent.PointerLeave, leave);
            node.removeEventListener(DomEvent.KeyDown, cancel);
        };
    }
    return { Bind: bind, Cancel: cancel };
}

function px(value)
{
    return Math.round(value) + config.pixelUnit;
}

/** Track only while open. Virtual references can be fixed points with no DOM element. */
export function FollowAnchor(anchor, popup, update)
{
    if (!popup.ownerDocument?.defaultView?.getComputedStyle)
    {
        update();
        return () => {};
    }
    return autoUpdate(anchor, popup, update);
}

function sizeToRoom(popup, matchWidth, isCurrent)
{
    return ({ availableWidth, availableHeight, rects }) =>
    {
        if (!isCurrent())
        {
            return;
        }
        popup.style.maxHeight = px(Math.max(0, availableHeight));
        popup.style.maxWidth = px(Math.max(0, availableWidth));
        if (matchWidth)
        {
            popup.style.width = px(rects.reference.width);
        }
    };
}

/** Reserve room only for bottom overlays in the surface's horizontal path. */
export function SurfacePadding(view, bounds, obstacles, margin)
{
    const latest = view.innerWidth - margin - bounds.width;
    const left = Math.max(margin, Math.min(bounds.left, latest));
    let bottom = margin;
    for (const rect of obstacles)
    {
        if (rect.top >= view.innerHeight * config.bottomStartRatio &&
            rect.top < view.innerHeight && rect.bottom > rect.top &&
            rect.left < left + bounds.width && rect.right > left)
        {
            bottom = Math.max(bottom, view.innerHeight - rect.top + margin);
        }
    }
    return { left: margin, right: margin, top: margin, bottom };
}

function surfaceInsets(popup, margin)
{
    const doc = popup.ownerDocument;
    const obstacles = Array.from(doc.querySelectorAll(config.bottomObstacles),
        node => node.getBoundingClientRect());
    return ({ x, rects }) => ({
        padding: SurfacePadding(doc.defaultView, { left: x, width: rects.floating.width }, obstacles, margin),
    });
}

function middleware(popup, options, isCurrent)
{
    const insets = surfaceInsets(popup, options.margin ?? config.edgeMarginPx);
    const apply = sizeToRoom(popup, options.matchWidth, isCurrent);
    // A previously constrained editor can appear to fit in the smaller space.
    // Prefer the roomier side so every field stays visible after scrolling.
    const direction = options.editor
        ? autoPlacement(state => ({ ...config.editorPlacement[options.placement], ...insets(state) }))
        : flip(insets);
    return [
        offset(options.gap ?? 0),
        direction,
        shift(state => ({ ...insets(state), crossAxis: options.point === true })),
        size(state => ({ ...insets(state), apply })),
    ];
}

/** Fit the surface to the viewport, dropping stale geometry after close or a newer update. */
export function FloatSurface(anchor, popup, options)
{
    let version = 0;
    let disposed = false;
    Object.assign(popup.style, {
        position: config.fixedPosition,
        top: config.initial,
        left: config.initial,
        right: config.autoValue,
        overflowY: config.overflow,
    });
    const update = async () =>
    {
        if (disposed || !popup.ownerDocument?.defaultView?.getComputedStyle)
        {
            return;
        }
        const request = ++version;
        const current = () => !disposed && request === version && popup.isConnected;
        const result = await computePosition(anchor, popup, {
            strategy: config.fixedPosition,
            placement: options.placement,
            middleware: middleware(popup, options, current),
        });
        if (current())
        {
            popup.style.left = px(result.x);
            popup.style.top = px(result.y);
        }
    };
    const stop = FollowAnchor(anchor, popup, () =>
    {
        if (options.onLost && (!anchor.isConnected || !anchor.getClientRects().length))
        {
            options.onLost();
            return;
        }
        update();
    });
    return () =>
    {
        disposed = true;
        stop();
    };
}

/** The first menu opens at a pointer or flush right. Children follow their parent row. */
export function FloatContext(popup, parent, point, settings)
{
    const flush = point.rightEdge !== null;
    const x = flush ? point.rightEdge : point.left;
    const reference = parent ?? { getBoundingClientRect: () => new DOMRect(x, point.top) };
    const root = flush ? config.placement.flush : config.placement.point;
    return FloatSurface(reference, popup, {
        point: !parent,
        placement: parent ? config.placement.submenu : root,
        gap: parent ? settings.submenuGapPx : 0,
        margin: settings.edgeMarginPx,
    });
}

function bindDismiss(anchor, popup, close, variant)
{
    const group = DismissGroup(variant, close);
    const unbind = [group.Bind(anchor), group.Bind(popup)];
    const outside = (event) =>
    {
        if (!popup.contains(event.target) && !anchor.contains(event.target))
        {
            close();
        }
    };
    const escape = (event) =>
    {
        if (event.key !== KeyName.Escape || event.defaultPrevented)
        {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
        if (anchor.isConnected)
        {
            anchor.focus?.();
        }
    };
    document.addEventListener(DomEvent.PointerDown, outside, true);
    document.addEventListener(DomEvent.KeyDown, escape, true);
    return () =>
    {
        unbind.forEach((remove) => remove());
        document.removeEventListener(DomEvent.PointerDown, outside, true);
        document.removeEventListener(DomEvent.KeyDown, escape, true);
    };
}

/**
 * Own placement and dismissal until the caller releases the surface.
 * @param anchor The visible control that invoked the popup.
 * @param popup The mounted menu, picker or editor.
 * @param options Variant, close action, alignment and optional spacing.
 * @returns Cleanup to run before removing the popup.
 */
export function OpenAnchoredSurface(anchor, popup, options)
{
    let released = false;
    const dismiss = bindDismiss(anchor, popup, options.close, options.variant);
    const stop = FloatSurface(anchor, popup, {
        placement: options.alignRight ? config.placement.end : config.placement.list,
        gap: options.gap ?? config.gapPx,
        margin: options.margin,
        editor: options.variant === SurfaceKinds.editor,
        onLost: () => queueMicrotask(() =>
        {
            if (!released)
            {
                options.close();
            }
        }),
    });
    return () =>
    {
        released = true;
        stop();
        dismiss();
    };
}
