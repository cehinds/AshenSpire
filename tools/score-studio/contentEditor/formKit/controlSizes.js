// The one place a Game rules form line decides its size: inline (label left, control right, one
// width per control type) or wide (the whole row). The numbers live in contentEditorUi.json.
import { FillTemplate } from '../../../../src/model/textTemplate.js';

function withUnit(number, unit)
{
    return `${number}${unit}`;
}

// A control's share is capped at what the label leaves, so the label keeps its minimum first.
function clampValue(controlSizes, size)
{
    const { pixel, container } = controlSizes.units;
    const capPercent = controlSizes.rowPercent - controlSizes.labelMinPercent;
    return FillTemplate(controlSizes.clampTemplate, {
        min: withUnit(size.minPx, pixel),
        share: withUnit(size.sharePercent, container),
        cap: withUnit(capPercent, container),
        max: withUnit(size.maxPx, pixel),
    });
}

// Below the configured width a row stacks; watched here because CSS cannot read the config.
function watchStacking(element, controlSizes)
{
    if (typeof ResizeObserver === 'undefined')
    {
        return;
    }
    const stack = () =>
    {
        const narrow = element.clientWidth > 0 && element.clientWidth < controlSizes.stackBelowPx;
        element.classList.toggle(controlSizes.classes.stacked, narrow);
    };
    new ResizeObserver(stack).observe(element);
    stack();
}

/** The hover title of a field: its full label, then its hint. */
export function FieldTitle(ui, field)
{
    return [field.label, field.hint].filter(Boolean).join(ui.formKit.controlSizes.titleJoin);
}

/** The CSS custom properties a form body needs: the shared height and one width per type. */
export function ControlSizeVariables(ui)
{
    const { controlSizes } = ui.formKit;
    const { variables, heightPx, units, widths } = controlSizes;
    const result = {
        [variables.height]: withUnit(heightPx, units.pixel),
    };
    for (const [type, size] of Object.entries(widths))
    {
        result[`${variables.widthPrefix}${type}`] = clampValue(controlSizes, size);
    }
    return result;
}

/** Puts the control sizes on a form body element, where its fields read them. */
export function ApplyControlSizes(element, ui)
{
    for (const [name, value] of Object.entries(ControlSizeVariables(ui)))
    {
        element.style.setProperty(name, value);
    }
    watchStacking(element, ui.formKit.controlSizes);
}

/** True when the field takes the whole row: its type, a multiline text, or layout "wide". */
export function FieldIsWide(ui, field)
{
    const { controlSizes } = ui.formKit;
    return field.layout === controlSizes.wideLayout
        || Boolean(field.multiline)
        || controlSizes.wideTypes.includes(field.type);
}

/** The class that marks a field line inline or wide. */
export function FieldLayoutClass(ui, field)
{
    const { classes } = ui.formKit.controlSizes;
    return FieldIsWide(ui, field)
        ? classes.wide
        : classes.inline;
}
