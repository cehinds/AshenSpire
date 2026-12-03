// Reusable JSON-configurable floating hover tooltip for Score Studio modals and dropdowns.
import defaultConfig from './hoverTooltip.json' with { type: 'json' };

const DomEvent = Object.freeze({
    focus: 'focus',
    blur: 'blur',
    pointerenter: 'pointerenter',
    pointerleave: 'pointerleave',
});
const Side = Object.freeze({
    left: 'left',
    right: 'right',
});
const PIXEL_UNIT = 'px';

function mergeConfig(overrides)
{
    return {
        ...defaultConfig,
        ...overrides,
        tags: {
            ...defaultConfig.tags,
            ...overrides?.tags,
        },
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

/** Creates a floating hover tooltip controller configured by hoverTooltip.json + caller overrides. */
export function CreateHoverTooltip({
    doc,
    config: overrides = {},
    boundaryElement = null,
})
{
    const config = mergeConfig(overrides);
    const { tags, classes } = config;
    const node = makeNode(doc, tags.block, classes.root);
    node.hidden = true;
    let timerId = 0;

    function clearTimer()
    {
        if (!timerId)
        {
            return;
        }
        clearTimeout(timerId);
        timerId = 0;
    }

    function positionAt(anchor)
    {
        if (!anchor)
        {
            return;
        }
        const anchorRect = anchor.getBoundingClientRect();
        const boundaryRect = (boundaryElement || anchor).getBoundingClientRect();
        const left = computeLeft(boundaryRect, config);
        const top = Math.min(
            Math.max(config.viewportMarginPx, anchorRect.top),
            window.innerHeight - config.bottomReservePx,
        );
        node.style.width = `${config.widthPx}${PIXEL_UNIT}`;
        node.style.left = `${left}${PIXEL_UNIT}`;
        node.style.top = `${top}${PIXEL_UNIT}`;
    }

    function show(content, anchor = null)
    {
        clearTimer();
        const parts = content?.parts || [];
        if (!config.enabled || !parts.length)
        {
            node.hidden = true;
            node.replaceChildren();
            return;
        }
        const children = [];
        if (config.showTitle && content.title)
        {
            children.push(makeNode(
                doc,
                tags.block,
                classes.title,
                content.title,
            ));
        }
        const meta = makeNode(doc, tags.block, classes.meta);
        for (const part of parts)
        {
            meta.append(makeNode(doc, tags.span, '', part));
        }
        children.push(meta);
        node.replaceChildren(...children);
        node.hidden = false;
        positionAt(anchor);
    }

    function schedule(content, anchor)
    {
        clearTimer();
        if (!config.enabled)
        {
            return;
        }
        timerId = setTimeout(
            () => show(content, anchor),
            config.delayMs,
        );
    }

    function hide()
    {
        show(null);
    }

    function bind(element, getContent)
    {
        element.addEventListener(DomEvent.pointerenter, () => schedule(getContent(), element));
        element.addEventListener(DomEvent.pointerleave, hide);
        element.addEventListener(DomEvent.focus, () => schedule(getContent(), element));
        element.addEventListener(DomEvent.blur, hide);
    }

    return {
        node,
        show,
        schedule,
        hide,
        bind,
    };
}
