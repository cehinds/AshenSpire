// A part's frame and pins: where it sits as { x, y, w, h } in percent of the card, with any
// edge optionally pinned to another layer's same edge by an offset. Pure functions on plain data.
import config from './partFrame.json' with { type: 'json' };

const NONE = 0;
const ONE = 1;
const { percent: PERCENT, sides: SIDES, blank: BLANK, edge: EDGE, keys: KEYS } = config;

function isSet(value)
{
    return value !== BLANK && value !== null && value !== undefined
        && Number.isFinite(Number(value));
}

/** True when any of a frame's values is set. */
export function FrameSet(frame)
{
    return KEYS.some((key) => isSet(frame?.[key]));
}

/** True when the pin holds a target and the edge has an offset. */
export function EdgePinned(pin, edge)
{
    return Boolean(pin?.to) && isSet(pin.edges?.[edge]);
}

/** The pinned edges of a pin, in top, right, bottom, left order. */
export function PinnedEdges(pin)
{
    return SIDES.filter((edge) => EdgePinned(pin, edge));
}

function ownRect(layer, frame, card)
{
    const [xKey, yKey, wKey, hKey] = KEYS;
    const percentOf = (key, whole) => Number(frame?.[key]) * whole / PERCENT;

    return {
        x: isSet(frame?.[xKey]) ? percentOf(xKey, card.w) : layer.x,
        y: isSet(frame?.[yKey]) ? percentOf(yKey, card.h) : layer.y,
        w: isSet(frame?.[wKey]) ? percentOf(wKey, card.w) : layer.w,
        h: isSet(frame?.[hKey]) ? percentOf(hKey, card.h) : layer.h,
    };
}

function pinnedEdges(own, pin, target, unit)
{
    const edges = {
        [EDGE.left]: own.x,
        [EDGE.top]: own.y,
        [EDGE.right]: own.x + own.w,
        [EDGE.bottom]: own.y + own.h,
    };
    if (!target)
    {
        return edges;
    }
    const offset = (name) => Number(pin.edges[name]) * unit;
    const pinned = (name) => EdgePinned(pin, name);
    const places = {
        [EDGE.left]: () => target.x + offset(EDGE.left),
        [EDGE.top]: () => target.y + offset(EDGE.top),
        [EDGE.right]: () => target.x + target.w - offset(EDGE.right),
        [EDGE.bottom]: () => target.y + target.h - offset(EDGE.bottom),
    };
    SIDES.filter(pinned).forEach((name) =>
    {
        edges[name] = places[name]();
    });

    return edges;
}

/**
 * The rectangle a part takes: its layout rectangle, then any frame values, then each pinned edge.
 * @param {object} plan { layer, frame, pin, target, card }: rectangles in card units; frame in
 *   percent of the card; card is { w, h } in card units.
 * @returns {object|null} { x, y, w, h } in card units, or null when nothing is left.
 */
export function ResolveFrameRect(plan)
{
    const { layer, frame, pin, target, card } = plan;
    const edges = pinnedEdges(ownRect(layer, frame, card), pin, target, card.w / PERCENT);
    const width = edges[EDGE.right] - edges[EDGE.left];
    const height = edges[EDGE.bottom] - edges[EDGE.top];

    return width > NONE && height > NONE
        ? {
            x: edges[EDGE.left],
            y: edges[EDGE.top],
            w: width,
            h: height,
        }
        : null;
}

// The frame with any blank value taken from where the part is drawn now.
function filledFrame(frame, current)
{
    return Object.fromEntries(KEYS.map((key) =>
        [key, isSet(frame?.[key]) ? Number(frame[key]) : current[key]]));
}

function movedFrame(frame, current, edge, delta)
{
    const next = filledFrame(frame, current);
    const [xKey, yKey, wKey, hKey] = KEYS;
    const moves = {
        [EDGE.left]: () =>
        {
            next[xKey] += delta;
            next[wKey] -= delta;
        },
        [EDGE.right]: () =>
        {
            next[wKey] += delta;
        },
        [EDGE.top]: () =>
        {
            next[yKey] += delta;
            next[hKey] -= delta;
        },
        [EDGE.bottom]: () =>
        {
            next[hKey] += delta;
        },
    };
    moves[edge]();

    return next;
}

function movedPin(part, edge, delta, card)
{
    const isVertical = edge === EDGE.top || edge === EDGE.bottom;
    const toCqw = isVertical
        ? delta * card.h / card.w
        : delta;
    const sign = edge === EDGE.top || edge === EDGE.left
        ? ONE
        : -ONE;

    return {
        ...part.pin,
        edges: {
            ...part.pin.edges,
            [edge]: Number(part.pin.edges[edge]) + sign * toCqw,
        },
    };
}

/**
 * One edge moved by exactly the pointer's delta. A pinned edge changes its offset; an unpinned
 * one changes the frame values.
 * @param {object} part { frame, pin } as stored.
 * @param {string} edge top, right, bottom or left.
 * @param {number} delta The move in percent of the card along the edge's axis (down or right is
 *   positive).
 * @param {object} context { current, card }: current is the part's rectangle now in percent of
 *   the card; card is { w, h } in card units.
 * @returns {object} The part with the change written; the input is left alone.
 */
export function MoveEdge(part, edge, delta, context)
{
    if (EdgePinned(part.pin, edge))
    {
        return {
            ...part,
            pin: movedPin(part, edge, delta, context.card),
        };
    }

    return {
        ...part,
        frame: movedFrame(part.frame, context.current, edge, delta),
    };
}

/** A whole part moved by the delta { x, y } on both axes, so its size is kept. */
export function MovePart(part, delta, context)
{
    const horizontal = [EDGE.left, EDGE.right].reduce(
        (moved, edge) => MoveEdge(moved, edge, delta.x, context),
        part,
    );

    return [EDGE.top, EDGE.bottom].reduce(
        (moved, edge) => MoveEdge(moved, edge, delta.y, context),
        horizontal,
    );
}

/**
 * A layout fit (fitTo, inset, x, y, w, h) as a frame and pin, so the look is kept.
 * @param {object} fit The older layerFit entry.
 * @param {object} units { card: {w, h} }: the card units the x, y, w and h are in.
 * @returns {{frame: object, pin: object}} The frame in percent; pin offsets in card widths.
 */
export function FrameFromFit(fit, units)
{
    const { card } = units;
    const [xKey, yKey, wKey, hKey] = KEYS;
    const side = (name) =>
    {
        if (isSet(fit.inset?.[name]))
        {
            return fit.inset[name];
        }

        return isSet(fit.inset?.all)
            ? fit.inset.all
            : NONE;
    };
    const percentOf = (value, whole) => (isSet(value) ? Number(value) / whole * PERCENT : BLANK);

    return {
        frame: {
            [xKey]: percentOf(fit[xKey], card.w),
            [yKey]: percentOf(fit[yKey], card.h),
            [wKey]: percentOf(fit[wKey], card.w),
            [hKey]: percentOf(fit[hKey], card.h),
        },
        pin: {
            to: fit.fitTo ?? BLANK,
            edges: Object.fromEntries(SIDES.map((name) => [
                name,
                fit.fitTo
                    ? side(name)
                    : BLANK,
            ])),
        },
    };
}

function migratedLayer(fit, units)
{
    const hasOlder = Boolean(fit.fitTo) || KEYS.some((key) => isSet(fit[key]));
    if (!hasOlder || fit.pin?.to || FrameSet(fit.frame))
    {
        return fit;
    }
    const { frame, pin } = FrameFromFit(fit, units);
    const cleared = Object.fromEntries(KEYS.map((key) => [key, BLANK]));

    return {
        ...fit,
        ...cleared,
        fitTo: BLANK,
        inset: {
            unit: fit.inset?.unit,
            all: BLANK,
            top: BLANK,
            right: BLANK,
            bottom: BLANK,
            left: BLANK,
        },
        frame,
        pin,
    };
}

/**
 * The art settings with each older layer fit turned into a frame and pin, and any text line's
 * offsetYCqw dropped because the flow places it now. The look is kept.
 * @param {object} art The balanceIllustratedCard value.
 * @param {object} units { card: {w, h}, offsetKey, logKey }.
 * @returns {{art: object, log: object[]}} A changed copy and what it dropped.
 */
export function MigrateFrames(art, units)
{
    const layerFit = art.rules?.textBox?.layerFit;
    const layers = Object.fromEntries(Object.entries(layerFit?.layers ?? {})
        .map(([id, fit]) => [id, migratedLayer(fit, units)]));
    const log = [];
    const rules = (art.textRules?.rules ?? []).map((rule, index) =>
    {
        if (!isSet(rule[units.offsetKey]))
        {
            return rule;
        }
        log.push({
            rule: rule.name || index,
            [units.offsetKey]: rule[units.offsetKey],
        });

        return {
            ...rule,
            [units.offsetKey]: BLANK,
        };
    });

    return {
        art: {
            ...art,
            rules: {
                ...art.rules,
                textBox: {
                    ...art.rules?.textBox,
                    layerFit: {
                        ...layerFit,
                        layers,
                    },
                },
            },
            textRules: {
                ...art.textRules,
                rules,
            },
        },
        log,
    };
}
