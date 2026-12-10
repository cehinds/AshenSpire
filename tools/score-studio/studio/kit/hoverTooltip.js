// Reusable JSON-configurable floating hover tooltip for Score Studio modals and dropdowns.
import defaultConfig from './hoverTooltip.json' with { type: 'json' };
import {
    LowerFromTopLayer,
    RaiseToTopLayer,
} from './topLayer.js';
import {
    DomEvent,
    DomTag,
} from './dom.js';

const {
    sides: Side,
    pixelUnit: PIXEL_UNIT,
} = defaultConfig.dom;

function mergeConfig(overrides)
{
    return {
        ...defaultConfig,
        ...overrides,
        classes: {
            ...defaultConfig.classes,
            ...overrides?.classes,
        },
    };
}

function makeNode(
    doc,
    tag,
    className,
    text = '',
)
{
    const node = doc.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (text)
    {
        node.textContent = text;
    }
    return node;
}

function computeLeft(boundaryRect, config)
{
    const rightStart = boundaryRect.right + config.gapPx;
    const maxRight = window.innerWidth - config.viewportMarginPx;
    const fitsRight = rightStart + config.widthPx <= maxRight;
    const leftStart = boundaryRect.left - config.gapPx - config.widthPx;
    const fitsLeft = leftStart >= config.viewportMarginPx;
    if (config.preferredSide === Side.left)
    {
        return fitsLeft
            ? leftStart
            : Math.min(rightStart, maxRight - config.widthPx);
    }
    return fitsRight
        ? rightStart
        : Math.max(config.viewportMarginPx, leftStart);
}

function computeTop(anchorRect, config)
{
    return Math.min(
        Math.max(config.viewportMarginPx, anchorRect.top),
        window.innerHeight - config.bottomReservePx,
    );
}

function pixels(value)
{
    return `${value}${PIXEL_UNIT}`;
}

/** Builds ordered tooltip detail strings from a JSON field list and a map of formatters. */
export function FormatTooltipParts(record, fields, formatters)
{
    if (!record || !Array.isArray(fields))
    {
        return [];
    }
    const parts = [];
    for (const field of fields)
    {
        const format = formatters[field];
        if (!format)
        {
            continue;
        }
        const value = format(record);
        if (value)
        {
            parts.push(value);
        }
    }
    return parts;
}

class HoverTooltip
{
    constructor(
        doc,
        config,
        boundaryElement,
    )
    {
        this.doc = doc;
        this.config = config;
        this.boundaryElement = boundaryElement;
        this.timerId = 0;
        this.node = makeNode(
            doc,
            DomTag.Div,
            config.classes.root,
        );
        this.node.hidden = true;
        this.show = this.show.bind(this);
        this.schedule = this.schedule.bind(this);
        this.hide = this.hide.bind(this);
        this.bind = this.bind.bind(this);
    }

    clearTimer()
    {
        if (!this.timerId)
        {
            return;
        }
        clearTimeout(this.timerId);
        this.timerId = 0;
    }

    positionAt(anchor)
    {
        if (!anchor)
        {
            return;
        }
        const { config } = this;
        const anchorRect = anchor.getBoundingClientRect();
        const boundaryRect = (this.boundaryElement || anchor).getBoundingClientRect();
        this.node.style.width = pixels(config.widthPx);
        this.node.style.left = pixels(computeLeft(boundaryRect, config));
        this.node.style.top = pixels(computeTop(anchorRect, config));
    }

    buildChildren(content, parts)
    {
        const { doc, config } = this;
        const { classes } = config;
        const children = [];
        if (config.showTitle && content.title)
        {
            children.push(makeNode(
                doc,
                DomTag.Div,
                classes.title,
                content.title,
            ));
        }
        const meta = makeNode(doc, DomTag.Div, classes.meta);
        for (const part of parts)
        {
            meta.append(makeNode(doc, DomTag.Span, '', part));
        }
        children.push(meta);
        return children;
    }

    show(content, anchor = null)
    {
        this.clearTimer();
        const parts = content?.parts || [];
        if (!this.config.enabled || !parts.length)
        {
            this.node.hidden = true;
            this.node.replaceChildren();
            LowerFromTopLayer(this.node);
            return;
        }
        this.node.replaceChildren(...this.buildChildren(content, parts));
        this.node.hidden = false;
        RaiseToTopLayer(this.node);
        this.positionAt(anchor);
    }

    schedule(content, anchor)
    {
        this.clearTimer();
        if (!this.config.enabled)
        {
            return;
        }
        this.timerId = setTimeout(
            () => this.show(content, anchor),
            this.config.delayMs,
        );
    }

    hide()
    {
        this.show(null);
    }

    bind(element, getContent)
    {
        const scheduleFor = () => this.schedule(getContent(), element);
        element.addEventListener(DomEvent.PointerEnter, scheduleFor);
        element.addEventListener(DomEvent.PointerLeave, this.hide);
        element.addEventListener(DomEvent.Focus, scheduleFor);
        element.addEventListener(DomEvent.Blur, this.hide);
    }
}

/** Creates a floating hover tooltip driven by hoverTooltip.json plus the caller's overrides. */
export function CreateHoverTooltip({
    doc,
    config: overrides = {},
    boundaryElement = null,
})
{
    return new HoverTooltip(
        doc,
        mergeConfig(overrides),
        boundaryElement,
    );
}
