import { DomAttr, DomTag, InputType } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import config from './library.json' with { type: 'json' };

const { classes } = config;

export function Button(label, run, style = classes.link)
{
    const node = El(DomTag.Button, style, label);
    node.onclick = run;
    return node;
}

export function Search(label, run)
{
    const control = El(DomTag.Input, classes.filter);
    control.type = InputType.search;
    control.placeholder = label;
    control.setAttribute(DomAttr.ariaLabel, label);
    control.oninput = () => run(control.value);
    return control;
}

function valueOf(node, previous)
{
    if (typeof previous === typeof true)
    {
        return node.checked;
    }
    if (typeof previous === typeof 0)
    {
        if (!Number.isFinite(node.valueAsNumber))
        {
            throw new Error(config.number);
        }
        return node.valueAsNumber;
    }
    return previous === null ? JSON.parse(node.value) : node.value;
}

function scalar(value)
{
    const multiline = typeof value === typeof ''
        && (value.length > config.short || /[\n\r]/.test(value));
    const node = El(multiline ? DomTag.TextArea : DomTag.Input, classes.input);
    if (typeof value === typeof true)
    {
        node.type = InputType.checkbox;
        node.checked = value;
    }
    else
    {
        if (typeof value === typeof 0)
        {
            node.type = InputType.number;
            node.step = config.any;
        }
        node.value = value ?? config.null;
    }
    return node;
}

function swatch(node)
{
    const control = El(DomTag.Input, classes.color);
    control.type = InputType.color;
    control.value = node.value;
    control.title = config.color;
    control.onchange = () =>
    {
        node.value = control.value;
        node.onchange();
    };
    return control;
}

function editor(row, change)
{
    const box = El(DomTag.Div, classes.field);
    const node = scalar(row.value);
    node.setAttribute(DomAttr.ariaLabel, row.title);
    node.onchange = () => change(row, node, () => valueOf(node, row.value));
    if (/^#[0-9a-f]{6}$/i.test(row.value))
    {
        const picker = swatch(node);
        node.oninput = () => { picker.value = node.value; };
        box.append(picker);
    }
    box.append(node);
    return box;
}

export function FieldRow(row, query, actions)
{
    const box = El(DomTag.Div, classes.line);
    const name = query ? row.title : row.labels.at(-1) ?? row.title;
    const label = El(DomTag.Span, classes.label, name);
    label.title = JSON.stringify(row.path);
    if (row.group)
    {
        const open = Button(name, () => actions.open(row), classes.group);
        open.title = row.title;
        const count = [row.length, config.words.count].join(config.space);
        open.append(El(DomTag.Span, classes.hint, count));
        box.append(open);
    }
    else
    {
        box.append(label, editor(row, actions.change));
    }
    return box;
}

export function ChangeRow(change)
{
    const line = El(DomTag.Div, classes.change);
    const render = value => JSON.stringify(value) ?? config.never;
    line.append(
        El(DomTag.Strong, classes.label, change.title),
        El(DomTag.Span, classes.before, render(change.old)),
        El(DomTag.Span, classes.after, render(change.next)),
    );
    return line;
}

export function Paginate(list, rows, render, empty)
{
    let offset = 0;
    const more = Button(config.continue, draw);
    function draw()
    {
        more.remove();
        const end = offset + config.limit;
        list.append(...rows.slice(offset, end).map(render));
        offset = end;
        if (offset < rows.length)
        {
            list.append(more);
        }
    }
    list.replaceChildren();
    list.scrollTop = 0;
    if (rows.length)
    {
        draw();
    }
    else
    {
        list.append(El(DomTag.Paragraph, classes.hint, empty));
    }
}
