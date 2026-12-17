// Resizable, hideable grid columns. The pure helpers turn column specs plus a user's prefs
// ({ widths, hidden }) into a grid-template-columns value and the next prefs; BindColumnResizers
// wires the dividers in a header row (drag to size, double-click to reset).
import config from './columnResizer.json' with { type: 'json' };
import { BeginPointerDrag } from '../pointerDrag.js';
import { DomEvent } from '../dom.js';

const {
    selectors: SELECTORS,
    dataKeys: DATA_KEYS,
    classes: CLASSES,
    trackJoin: TRACK_JOIN,
    pixelUnit: UNIT,
    fractionUnit: FRACTION,
} = config;

/** The prefs of a user who changed nothing. */
export function EmptyColumnPrefs()
{
    return structuredClone(config.emptyPrefs);
}

/** A width kept between the column's minPx and maxPx. */
export function ClampColumnWidth({
    width,
    column,
})
{
    const number = Number.isFinite(Number(width))
        ? Number(width)
        : column.defaultPx;
    return Math.min(column.maxPx, Math.max(column.minPx, Math.round(number)));
}

/** The columns that are not hidden, in order. */
export function VisibleColumns({
    columns,
    prefs,
})
{
    return columns.filter(column => !prefs.hidden.includes(column.id));
}

// A pixel width may shrink to the column's minimum, so the row never grows past its pane.
function shrinkableTrack(column, width, unit = UNIT)
{
    return config.shrinkTrack
        .replace(config.shrinkTokens.min, column.minPx + UNIT)
        .replace(config.shrinkTokens.max, width + unit);
}

function trackOf(column, prefs, narrow)
{
    const stored = prefs.widths[column.id];
    if (column.fit)
    {
        const widest = config.fitMaxTrack
            .replace(config.fitTokens.var, column.fitVar)
            .replace(config.shrinkTokens.max, column.defaultPx + UNIT);
        return config.fitTrack
            .replace(config.fitTokens.minVar, column.fitMinVar)
            .replace(config.shrinkTokens.min, column.minPx + UNIT)
            .replace(config.shrinkTokens.max, stored === undefined
                ? widest
                : stored + UNIT);
    }
    if (column.fluid)
    {
        return shrinkableTrack(column, stored ?? column.defaultPx, FRACTION);
    }
    if (stored !== undefined)
    {
        return shrinkableTrack(column, stored);
    }
    if (narrow && column.narrowTrack)
    {
        return column.narrowTrack;
    }
    return column.track
        ?? shrinkableTrack(column, column.defaultPx);
}

/** The grid-template-columns value: one track per visible column, then a spacer unless one is fluid. */
export function ColumnTemplate({
    columns,
    prefs,
    narrow = false,
    spacerTrack,
})
{
    const visible = VisibleColumns({
        columns,
        prefs,
    });
    const tracks = visible.map(column => trackOf(column, prefs, narrow));
    const fills = visible.some(column => column.fluid);
    return fills
        ? tracks.join(TRACK_JOIN)
        : [...tracks, spacerTrack].join(TRACK_JOIN);
}

/** Prefs with one column's width set (clamped), or cleared when width is null. */
export function WithColumnWidth({
    prefs,
    column,
    width,
})
{
    const widths = { ...prefs.widths };
    if (width === null)
    {
        delete widths[column.id];
    }
    else
    {
        widths[column.id] = ClampColumnWidth({
            width,
            column,
        });
    }
    return {
        ...prefs,
        widths,
    };
}

/** Prefs with one column shown or hidden; a column that cannot hide is left alone. */
export function WithColumnToggled({
    prefs,
    column,
})
{
    if (!column.hideable)
    {
        return prefs;
    }
    const hidden = prefs.hidden.includes(column.id)
        ? prefs.hidden.filter(id => id !== column.id)
        : [...prefs.hidden, column.id];
    return {
        ...prefs,
        hidden,
    };
}

// dataset keys are camelCased by the browser, so read the attribute by its written name.
function dataValue(element, key)
{
    return element.getAttribute(config.attributePrefix + key);
}

function currentWidth(header, columnId)
{
    const cells = [...header.querySelectorAll(SELECTORS.cell)];
    const cell = cells.find(item => dataValue(item, DATA_KEYS.column) === columnId);
    return cell.getBoundingClientRect().width;
}

function dragDivider(event, divider, context)
{
    const columnId = dataValue(divider, DATA_KEYS.divider);
    const column = context.columns.find(item => item.id === columnId);
    const startWidth = currentWidth(context.header, column.id);
    const startX = event.clientX;
    event.preventDefault();
    BeginPointerDrag({
        event,
        thresholdPx: config.thresholdPx,
        onStart: () =>
        {
            divider.classList.add(CLASSES.dragging);
            context.header.style.setProperty(
                config.guideHeightVar,
                context.guideHeight() + UNIT,
            );
        },
        onMove: point => context.apply(column, startWidth + point.x - startX),
        onCommit: () => divider.classList.remove(CLASSES.dragging),
        onCancel: () =>
        {
            divider.classList.remove(CLASSES.dragging);
            context.apply(column, startWidth);
        },
    });
}

/**
 * Wires the dividers under `header`. apply(column, width) sets a width (null resets it);
 * guideHeight() is the pixel height of the line drawn while dragging.
 */
export function BindColumnResizers({
    header,
    columns,
    apply,
    guideHeight,
})
{
    const context = {
        header,
        columns,
        apply,
        guideHeight,
    };
    header.querySelectorAll(SELECTORS.divider).forEach(divider =>
    {
        divider.addEventListener(DomEvent.PointerDown, event =>
        {
            dragDivider(event, divider, context);
        });
        divider.addEventListener(DomEvent.DoubleClick, () =>
        {
            const columnId = dataValue(divider, DATA_KEYS.divider);
            const column = columns.find(item => item.id === columnId);
            apply(column, null);
        });
    });
}
