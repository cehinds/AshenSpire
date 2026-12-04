// The floating windows of a dock layout: a positioned window per float node with its own title
// bar, a close button and eight resize handles. Windows are made once and reconciled; their
// rect lives in layout.floats and is clamped on screen when drawn.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { ClampFloatRect, ResizeFloatRect } from './dockFloatRect.js';
import { FirstGroupUnder } from './dockTree.js';
import {
    CreateElement,
    ReconcileChildren,
} from './dockDom.js';
import { BeginPointerDrag } from '../kit/pointerDrag.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const HANDLE_NAMES = Object.keys(workspace.float.handles);
const PIXELS = workspace.sizeUnit;
const NONE = 0;

function setRect(element, rect)
{
    element.style.left = `${rect.left}${PIXELS}`;
    element.style.top = `${rect.top}${PIXELS}`;
    element.style.width = `${rect.width}${PIXELS}`;
    element.style.height = `${rect.height}${PIXELS}`;
}

export class FloatLayer
{
    /** handlers: { onCloseFloat(id), onChange() }; nodeElement(id) draws the float's node. */
    constructor({ layout, panes, text, handlers, nodeElement })
    {
        this.layout = layout;
        this.panes = panes;
        this.text = text;
        this.handlers = handlers;
        this.nodeElement = nodeElement;
        this.records = new Map();
        this.Element = CreateElement(TAGS.block, CLASSES.floatLayer);
    }

    /** The saved rect as it is drawn: clamped to the workspace, or as saved when it has no size. */
    RectOf(id)
    {
        const saved = this.layout.floats[id];
        const bounds = this.#bounds();
        const hasSize = bounds.width > NONE && bounds.height > NONE;
        return hasSize
            ? ClampFloatRect(saved, bounds)
            : { ...saved };
    }

    /** Draws every window again at its clamped rect; nothing is written back to the layout. */
    Redraw()
    {
        for (const id of this.records.keys())
        {
            this.Apply(id);
        }
    }

    /** Redraws one window's rect now, for a drag in progress. */
    Apply(id)
    {
        setRect(this.records.get(id).window, this.RectOf(id));
    }

    Render(placed)
    {
        const ids = Object.keys(this.layout.floats);
        const windows = ids.map((id) => this.#renderWindow(id, placed));
        ReconcileChildren(this.Element, windows);
        for (const id of [...this.records.keys()].filter((key) => !ids.includes(key)))
        {
            this.records.delete(id);
        }
    }

    #bounds()
    {
        const area = this.Element.parentNode?.getBoundingClientRect?.();
        return {
            width: area?.width ?? Infinity,
            height: area?.height ?? Infinity,
        };
    }

    #renderWindow(id, placed)
    {
        const record = this.#record(id);
        const group = FirstGroupUnder(this.layout, id);
        const active = this.panes.get(group?.active);
        record.title.setAttribute(ATTRIBUTES.pane, active?.Id ?? '');
        record.titleText.textContent = active?.Title ?? '';
        ReconcileChildren(record.body, [this.nodeElement(id, placed)]);
        setRect(record.window, this.RectOf(id));
        return record.window;
    }

    #record(id)
    {
        if (!this.records.has(id))
        {
            this.records.set(id, this.#buildWindow(id));
        }
        return this.records.get(id);
    }

    #buildWindow(id)
    {
        const window = CreateElement(TAGS.block, CLASSES.float);
        window.setAttribute(ATTRIBUTES.node, id);
        const title = CreateElement(TAGS.block, CLASSES.floatTitle);
        const titleText = CreateElement(TAGS.block, CLASSES.floatTitleText);
        const close = this.#closeButton(id);
        title.append(titleText, close);
        const body = CreateElement(TAGS.block, CLASSES.floatBody);
        window.append(title, body, ...HANDLE_NAMES.map((name) => this.#handle(id, name)));
        return {
            window,
            title,
            titleText,
            body,
        };
    }

    #closeButton(id)
    {
        const button = CreateElement(TAGS.button, CLASSES.paneButton, CLASSES.floatClose);
        button.textContent = this.text(DOM.paneActionText.close.glyph);
        button.title = this.text(DOM.floatCloseTip);
        button.addEventListener(EVENTS.click, () => this.handlers.onCloseFloat?.(id));
        return button;
    }

    #handle(id, name)
    {
        const handle = CreateElement(
            TAGS.block,
            CLASSES.floatHandle,
            `${CLASSES.floatHandlePrefix}${name}`,
        );
        handle.setAttribute(ATTRIBUTES.handle, name);
        handle.addEventListener(EVENTS.pointerDown, (event) => this.#resize(event, id, name));
        return handle;
    }

    #resize(event, id, name)
    {
        event.preventDefault?.();
        event.stopPropagation?.();
        const start = this.RectOf(id);
        const bounds = this.#bounds();
        const window = this.records.get(id).window;
        const apply = (rect) =>
        {
            this.layout.floats[id] = rect;
            setRect(window, rect);
        };
        BeginPointerDrag({
            event,
            thresholdPx: workspace.splitters.thresholdPx,
            onMove: (point) =>
            {
                const travel = {
                    x: point.x - event.clientX,
                    y: point.y - event.clientY,
                };
                apply(ResizeFloatRect(start, name, travel, bounds));
            },
            onCommit: () => this.handlers.onChange?.(),
            onCancel: () => apply(start),
        });
    }
}

/** Floats are drawn on screen when the window shrinks; their saved rect is left alone. */
export function BindFloatRedraw(floatLayer)
{
    const onResize = () => floatLayer.Redraw();
    window.addEventListener(DOM.events.resize, onResize);
    return () => window.removeEventListener(DOM.events.resize, onResize);
}
