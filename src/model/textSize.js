// Text sizes in points or pixels: the conversions between a stored size, the design pixels it
// means at the card's design width, and the older multiple of a base size.
const NONE = 0;
const NEUTRAL = 1;

function unitOf(units, unit)
{
    return units.units[unit ?? units.unit] ?? units.units[units.unit];
}

/** A stored size as design pixels, the pixels it takes on a card of the design width. */
export function DesignPxOf(size, units, unit)
{
    return Number(size) * unitOf(units, unit).pxPer;
}

/** A stored size as pixels on a card that is cardWidthPx wide. */
export function CardPxOf(size, units, cardWidthPx)
{
    return DesignPxOf(size, units) * cardWidthPx / units.designWidthPx;
}

/** The multiple of a base size (in design px) that a stored size is. */
export function ScaleOfSize(size, units, basePx)
{
    return DesignPxOf(size, units) / basePx;
}

/** The stored size that a multiple of a base size (in design px) comes to, rounded for display. */
export function SizeOfScale(scale, units, basePx)
{
    const exact = Number(scale) * basePx / unitOf(units).pxPer;

    return Math.round(exact / units.roundTo) * units.roundTo;
}

/**
 * A size changed by a factor, snapped to the handle step: what a dragged scale handle writes.
 * @param {number} size The size now, in the project unit.
 * @param {number} factor The drag's scale, 1 for no change.
 * @param {object} units The size units (snapStep).
 * @returns {number} The new size, never under one step.
 */
export function ScaledSize(size, factor, units)
{
    const snapped = Math.round(Number(size) * factor / units.snapStep) * units.snapStep;

    return Math.max(snapped, units.snapStep);
}

/** True when a stored size holds a usable number. */
export function IsSize(value)
{
    return value !== '' && value !== null && value !== undefined && Number(value) > NONE;
}

function migrateEntry(entry, units, layerPx, scale)
{
    if (IsSize(entry.sizePt) || !IsSize(scale))
    {
        return entry;
    }

    return {
        ...entry,
        sizePt: SizeOfScale(scale, units, layerPx),
        sizeScale: '',
    };
}

/** True when the global or a rule still holds a size multiple that has no size beside it. */
export function HoldsSizeMultiple(textRules)
{
    return [textRules.global, ...textRules.rules]
        .some((entry) => IsSize(entry.sizeScale) && !IsSize(entry.sizePt));
}

/**
 * The text rules with each size multiple turned into a size in the project unit, so the text
 * keeps its look. The global size is filled in too, so a line no rule scales keeps its size.
 * Nothing changes when no rule or global holds a multiple.
 * @param {object} textRules The text rules.
 * @param {number} layerPx The rules text layer's size as drawn, in design px; the multiples
 *   scale it.
 * @param {object} units The size units; the rules' own when left out.
 * @returns {object} A changed copy; the input is left alone.
 */
export function MigrateTextRules(textRules, layerPx, units = textRules.sizeUnits)
{
    if (!HoldsSizeMultiple(textRules))
    {
        return textRules;
    }
    const globalScale = IsSize(textRules.global.sizeScale)
        ? textRules.global.sizeScale
        : NEUTRAL;

    return {
        ...textRules,
        global: migrateEntry(textRules.global, units, layerPx, globalScale),
        rules: textRules.rules.map((rule) =>
            migrateEntry(rule, units, layerPx, rule.sizeScale)),
    };
}

/**
 * The fit behaviour of a text box. Auto scale off is fixed; on is the saved behaviour, and a
 * saved fixed with auto scale on means shrink. An older box without either keeps what its
 * scales meant: grow when it allowed more than its set size.
 */
export function FitBehaviourOf(textBox)
{
    const { fitBehaviours } = textBox;
    const words = textBox.autoScaleWords ?? {};
    const given = textBox.autoScale;
    const isOff = given === false || (given !== undefined && given === words.off);
    const isOn = given === true || (given !== undefined && given === words.on);
    if (isOff)
    {
        return fitBehaviours.fixed;
    }
    if (textBox.fitBehaviour && textBox.fitBehaviour !== fitBehaviours.fixed)
    {
        return textBox.fitBehaviour;
    }
    if (textBox.fitBehaviour && isOn)
    {
        return fitBehaviours.shrink;
    }
    if (textBox.fitBehaviour)
    {
        return textBox.fitBehaviour;
    }
    const grows = Number(textBox.maxScale) > NEUTRAL;

    return grows
        ? fitBehaviours.grow
        : fitBehaviours.shrink;
}

/** True when the text resizes with its box: any fit behaviour but fixed. */
export function AutoScaleOf(textBox)
{
    return FitBehaviourOf(textBox) !== textBox.fitBehaviours.fixed;
}

/** A size as card widths out of the configured total: what a line that keeps its size writes. */
export function CardWidthsOfSize(size, units)
{
    return DesignPxOf(size, units) / units.designWidthPx * units.cardWidthCqw;
}
