// The one place a Game rules form line decides its size: inline (label left, control right, one
// width per control type) or wide (the whole row). The numbers live in contentEditorUi.json.
import { FillTemplate } from '../../engineAdapter.js';
import { EffectiveControlSizes, OnFormRowsChanged } from './formRowSettings.js';

function withUnit(number, unit)
{
    return `${number}${unit}`;
}

// A control's share is capped at what the label leaves, so the label keeps its minimum first.
function shareValue(controlSizes, size)
{
    const { container } = controlSizes.units;
    const capPercent = controlSizes.rowPercent - controlSizes.labelMinPercent;
    return FillTemplate(controlSizes.shareTemplate, {
        share: withUnit(size.sharePercent, container),
        cap: withUnit(capPercent, container),
    });
}

// What a control's width is before its clamp: its content, its typical characters, or a share.
function widthValue(controlSizes, size)
{
    if (size.ch)
    {
        return FillTemplate(controlSizes.chTemplate, {
            ch: size.ch,
            padding: withUnit(controlSizes.paddingPx, controlSizes.units.pixel),
        });
    }
    return shareValue(controlSizes, size);
}

function clampValue(controlSizes, size)
{
    if (size.content)
    {
        return controlSizes.contentWidth;
    }
    const { pixel } = controlSizes.units;
    return FillTemplate(controlSizes.clampTemplate, {
        min: withUnit(size.minPx, pixel),
        value: widthValue(controlSizes, size),
        max: withUnit(size.maxPx, pixel),
    });
}

// Below the configured width a row stacks; watched here because CSS cannot read the config.
function watchStacking(element, ui)
{
    if (!globalThis.ResizeObserver)
    {
        return;
    }
    const stack = () =>
    {
        const { stackBelowPx, classes } = EffectiveControlSizes(ui.formKit.controlSizes);
        const narrow = element.clientWidth > 0 && element.clientWidth < stackBelowPx;
        element.classList.toggle(classes.stacked, narrow);
    };
    new ResizeObserver(stack).observe(element);
    stack();
}

/** The hover title of a field: its full label, then its hint. */
export function FieldTitle(ui, field)
{
    return [field.label, field.hint].filter(Boolean).join(ui.formKit.controlSizes.titleJoin);
}

/** The CSS custom properties a form body needs: the shared height, a width and a range per type. */
export function ControlSizeVariables(ui)
{
    const controlSizes = EffectiveControlSizes(ui.formKit.controlSizes);
    const { variables, sharedVariables, heightPx, units, widths } = controlSizes;
    const result = {
        [variables.height]: withUnit(heightPx, units.pixel),
    };
    for (const [type, size] of Object.entries(widths))
    {
        result[`${variables.widthPrefix}${type}`] = clampValue(controlSizes, size);
        result[`${sharedVariables.min}${type}`] = withUnit(size.minPx, units.pixel);
        result[`${sharedVariables.max}${type}`] = withUnit(size.maxPx, units.pixel);
    }
    return result;
}

function setVariables(element, ui)
{
    for (const [name, value] of Object.entries(ControlSizeVariables(ui)))
    {
        element.style.setProperty(name, value);
    }
}

/** Puts the control sizes on a form body element, and keeps them current as they are tuned. */
export function ApplyControlSizes(element, ui)
{
    setVariables(element, ui);
    watchStacking(element, ui);
    OnFormRowsChanged(() =>
    {
        if (element.isConnected)
        {
            setVariables(element, ui);
        }
    });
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
