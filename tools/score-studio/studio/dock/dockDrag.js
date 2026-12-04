// Drag a pane by its tab or tool title, or a floating window by its title bar: shows the drop
// guides and a preview of where it lands, and hands the drop to the workspace. Escape cancels.
import workspace from './dockWorkspace.json' with { type: 'json' };
import kitConfig from '../kit/dockablePane.json' with { type: 'json' };
import {
    BuildDropHandles,
    DropTarget,
    HitDropHandle,
} from './dockDropTargets.js';
import {
    CreateElement,
    ReconcileChildren,
} from './dockDom.js';
import { MoveFloatRect } from './dockFloatRect.js';
import { FirstGroupUnder } from './dockTree.js';
import { BeginPointerDrag } from '../kit/pointerDrag.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const SELECTORS = DOM.selectors;
const DROP = workspace.drop;
const PIXELS = workspace.sizeUnit;
const PRIMARY_BUTTON = 0;
const NEXT_TICK_MS = 0;
const CAPTURE = true;

function place(element, rect, area)
{
    element.style.left = `${rect.left - area.left}${PIXELS}`;
    element.style.top = `${rect.top - area.top}${PIXELS}`;
    element.style.width = `${rect.width}${PIXELS}`;
    element.style.height = `${rect.height}${PIXELS}`;
}

// The guides and the translucent preview drawn above the workspace during a drag.
class DropOverlay
{
    constructor()
    {
        this.Element = CreateElement(TAGS.block, CLASSES.overlay);
        this.preview = CreateElement(TAGS.block, CLASSES.preview);
        this.guides = new Map();
    }

    Show(handles, hit, area)
    {
        const guides = handles.map((handle) => this.#guide(handle, hit, area));
        place(this.preview, hit?.preview ?? area, area);
        this.preview.classList.toggle(CLASSES.hidden, !hit);
        ReconcileChildren(this.Element, [this.preview, ...guides]);
    }

    Hide()
    {
        this.Element.remove();
    }

    #guide(handle, hit, area)
    {
        if (!this.guides.has(handle.id))
        {
            const guide = CreateElement(TAGS.block, CLASSES.guide);
            guide.setAttribute(ATTRIBUTES.guide, handle.id);
            this.guides.set(handle.id, guide);
        }
        const guide = this.guides.get(handle.id);
        guide.textContent = DROP.glyphs[handle.id] ?? '';
        place(guide, handle.rect, area);
        guide.classList.toggle(CLASSES.guideHover, hit?.id === handle.id);
        return guide;
    }
}

export class DockDragController
{
    /** handlers: { onDrop(source, target), onFloatMoved() }; source: { paneIds, floatId }. */
    constructor({ renderer, layout, panes, handlers })
    {
        this.renderer = renderer;
        this.layout = layout;
        this.panes = panes;
        this.handlers = handlers;
        this.overlay = new DropOverlay();
    }

    Attach()
    {
        this.renderer.Root.addEventListener(EVENTS.pointerDown, (event) => this.#onDown(event));
    }

    #onDown(event)
    {
        if (event.button !== undefined && event.button !== PRIMARY_BUTTON)
        {
            return;
        }
        const source = this.#sourceOf(event.target);
        if (source)
        {
            this.#begin(event, source);
        }
    }

    #isDraggable(paneIds)
    {
        const entries = paneIds.map((id) => this.panes.get(id)?.entry);
        return entries.length > 0 && entries.every((entry) => entry?.draggable);
    }

    #sourceOf(target)
    {
        const floatTitle = target.closest(SELECTORS.floatTitle);
        if (floatTitle && !target.closest(SELECTORS.headButton))
        {
            return this.#floatSource(floatTitle);
        }
        const tab = target.closest(SELECTORS.tab);
        if (tab)
        {
            return this.#paneSource(tab);
        }
        const head = target.closest(SELECTORS.head);
        return head && !target.closest(SELECTORS.headButton)
            ? this.#paneSource(head)
            : null;
    }

    #paneSource(grip)
    {
        const paneId = grip.closest(SELECTORS.paneOwner)?.getAttribute(ATTRIBUTES.pane);
        return this.#isDraggable([paneId])
            ? {
                paneIds: [paneId],
                floatId: null,
            }
            : null;
    }

    #floatSource(title)
    {
        const floatId = title.closest(SELECTORS.floatWindow)?.getAttribute(ATTRIBUTES.node);
        const paneIds = FirstGroupUnder(this.layout, floatId)?.children ?? [];
        return this.#isDraggable(paneIds)
            ? { paneIds: [...paneIds], floatId }
            : null;
    }

    #begin(event, source)
    {
        const drag = {
            source,
            origin: event,
            geometry: null,
            hit: null,
            startRect: source.floatId
                ? this.renderer.FloatRect(source.floatId)
                : null,
        };
        BeginPointerDrag({
            event,
            thresholdPx: kitConfig.dragThresholdPx,
            onStart: () => this.#start(drag),
            onMove: (point) => this.#move(drag, point),
            onCommit: (point) => this.#commit(drag, point),
            onCancel: () => this.#cancel(drag),
        });
    }

    #start(drag)
    {
        drag.geometry = this.renderer.Geometry();
        this.renderer.Root.append(this.overlay.Element);
        const swallow = (event) => event.stopPropagation();
        this.renderer.Root.addEventListener(EVENTS.click, swallow, CAPTURE);
        drag.stopSwallowing = () => setTimeout(
            () => this.renderer.Root.removeEventListener(EVENTS.click, swallow, CAPTURE),
            NEXT_TICK_MS,
        );
    }

    #move(drag, point)
    {
        const handles = BuildDropHandles(drag.geometry, point);
        drag.hit = HitDropHandle(handles, point);
        this.overlay.Show(handles, drag.hit, drag.geometry.workspace);
        if (drag.source.floatId && !drag.hit)
        {
            this.#moveWindow(drag, point);
        }
    }

    #moveWindow(drag, point)
    {
        const area = drag.geometry.workspace;
        const travel = {
            x: point.x - drag.origin.clientX,
            y: point.y - drag.origin.clientY,
        };
        const bounds = {
            width: area.width,
            height: area.height,
        };
        this.layout.floats[drag.source.floatId] = MoveFloatRect(drag.startRect, travel, bounds);
        this.renderer.floatLayer.Apply(drag.source.floatId);
    }

    #commit(drag, point)
    {
        this.#finish(drag);
        const target = drag.source.floatId && !drag.hit
            ? null
            : DropTarget(drag.hit, point, drag.geometry.workspace);
        if (target)
        {
            this.handlers.onDrop(drag.source, target);
            return;
        }
        this.handlers.onFloatMoved?.();
    }

    #cancel(drag)
    {
        this.#finish(drag);
        if (drag.source.floatId)
        {
            this.layout.floats[drag.source.floatId] = drag.startRect;
            this.renderer.floatLayer.Apply(drag.source.floatId);
        }
    }

    #finish(drag)
    {
        this.overlay.Hide();
        drag.stopSwallowing?.();
    }
}
