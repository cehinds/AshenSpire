import config from './systems.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import { Button, Input } from '../authorControls.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { StudioProviders, RegisterProviders } from './registry.js';

const { classes, words } = config;
export const ControlProviders = StudioProviders;

function stepper(input, label, change)
{
    const host = El(DomTag.Div, classes.stepper);
    function stepButton(text, step)
    {
        const button = Button(text, () =>
        {
            step();
            change();
        });
        button.setAttribute(DomAttr.ariaLabel, [text, label].join(author.space));
        return button;
    }
    host.append(
        stepButton(words.stepDown, () => input.stepDown()),
        input,
        stepButton(words.stepUp, () => input.stepUp()),
    );
    return host;
}

RegisterProviders(ControlProviders, { properties: { input: element => element, stepper } });

export function NumericField({ field, value, control, update })
{
    const input = Input(value, author.types.number);
    input.required = true;
    input.step = field.step ?? config.steps.unit;
    if (field.min !== undefined)
    {
        input.min = field.min;
    }
    if (field.max !== undefined)
    {
        input.max = field.max;
    }
    input.setAttribute(DomAttr.ariaLabel, field.label);
    const change = () => update(input.valueAsNumber, input.validity.valid);
    input.addEventListener(DomEvent.Input, change);
    const row = El(DomTag.Div, author.classes.field);
    const label = El(DomTag.Span, '', field.label);
    const render = ControlProviders.resolve(config.slots.properties, control);
    row.append(label, render(input, field.label, change));
    return { row, input, label };
}

export function Highlight(button, active)
{
    button.classList.toggle(classes.active, active);
    button.setAttribute(config.attributes.pressed, String(active));
}

export function Comparison(label, before, after)
{
    const row = El(DomTag.Div, classes.line);
    row.append(
        El(DomTag.Span, '', label),
        El(DomTag.Span, classes.current, String(before)),
        El(DomTag.Strong, '', String(after)),
    );
    return row;
}
