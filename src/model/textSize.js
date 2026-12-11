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

/** True when a stored size holds a usable number. */
export function IsSize(value)
{
    return value !== '' && value !== null && value !== undefined && Number(value) > NONE;
}

function migrateEntry(entry, units, basePx)
{
    if (!IsSize(entry.sizeScale) || IsSize(entry.sizePt))
    {
        return entry;
    }

    return {
        ...entry,
        sizePt: SizeOfScale(entry.sizeScale, units, basePx),
        sizeScale: '',
    };
}

/**
 * The text rules with each size multiple turned into a size in the project unit, so the text
 * keeps its look. A rule that already has a size is left alone.
 * @param {object} textRules The text rules.
 * @param {number} basePx The rules text's own size in design px, which the multiples scale.
 * @param {object} units The size units; the rules' own when left out.
 * @returns {object} A changed copy; the input is left alone.
 */
export function MigrateTextRules(textRules, basePx, units = textRules.sizeUnits)
{
    const sizeUnits = units;

    return {
        ...textRules,
        global: migrateEntry(textRules.global, sizeUnits, basePx),
        rules: textRules.rules.map((rule) => migrateEntry(rule, sizeUnits, basePx)),
    };
}

/** The fit behaviour an older text box meant: grow when it allowed more than its set size. */
export function FitBehaviourOf(textBox)
{
    if (textBox.fitBehaviour)
    {
        return textBox.fitBehaviour;
    }
    const { fitBehaviours } = textBox;
    const grows = Number(textBox.maxScale) > NEUTRAL;

    return grows
        ? fitBehaviours.grow
        : fitBehaviours.shrink;
}
