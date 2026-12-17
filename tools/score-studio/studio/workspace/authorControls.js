import config from './authoring.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../kit/dom.js';
import { Modal } from './kit/modal.js';
import { El } from './kit/el.js';

const { classes } = config;

export function Group(...children)
{
    const group = El(DomTag.Div, classes.bar);
    group.append(...children);
    return group;
}

export function Button(label, run, style = classes.button)
{
    const button = El(DomTag.Button, style, label);
    button.addEventListener(DomEvent.Click, run);
    return button;
}

export function Field(label, input)
{
    const row = El(DomTag.Label, classes.field);
    input.setAttribute(DomAttr.ariaLabel, label);
    row.append(El(DomTag.Span, '', label), input);
    return row;
}

export function Input(value, type = config.types.text)
{
    const input = El(DomTag.Input, classes.control);
    input.type = type;
    input.value = value;
    return input;
}

export function Select(choices, value)
{
    const select = El(DomTag.Select, classes.control);
    for (const choice of choices)
    {
        const option = El(DomTag.Option, '', choice.label);
        option.value = choice.value;
        select.append(option);
    }
    if (value !== undefined)
    {
        select.value = value;
    }
    return select;
}

export function Feedback()
{
    const node = El(DomTag.Div, classes.status);
    node.setAttribute(config.live, config.polite);
    return node;
}

export function Report(node, message, error = false)
{
    node.className = error ? classes.error : classes.status;
    node.textContent = message;
}

/** Cancel, backdrop clicks and Escape all protect an unfinished draft. */
export function CanDiscard(view, changed)
{
    if (!changed || view.discarded)
    {
        return true;
    }
    if (!view.prompt)
    {
        view.prompt = Modal({
            title: config.words.dismiss,
            confirm: config.words.discardAll,
            cancelLabel: config.words.keep,
            danger: true,
        }).then(answer =>
        {
            view.prompt = null;
            if (answer)
            {
                view.discarded = true;
                view.cancel();
            }
        });
    }
    return false;
}
