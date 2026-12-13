import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field, Input, Select } from '../authorControls.js';
import table from './balance.json' with { type: 'json' };

const {
    classes: css,
    words,
    format,
} = table;
const theme = table.classes;
const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: format.decimal });
const signed = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: format.decimal,
    signDisplay: table.signDisplay,
});

const number = value => numbers.format(value);
const sign = value => signed.format(value);
const div = style => El(DomTag.Div, style);
const label = (text, style) =>
    El(
        DomTag.Span,
        style,
        text,
    );
const note = text =>
    El(
        DomTag.Paragraph,
        theme.note,
        text,
    );
const title = text =>
    El(
        DomTag.Heading4,
        theme.name,
        text,
    );
const options = values => values.map(value => ({ label: value, value }));
function tone(value)
{
    if (!value)
    {
        return theme.muted;
    }
    return value > 0
        ? theme.positive
        : theme.negative;
}
const delta = value =>
    label(
        value
            ? sign(value)
            : format.zero,
        tone(value),
    );
const action = (text, run) =>
    Button(
        text,
        run,
        theme.link,
    );
const bar = (...controls) =>
{
    const node = div(theme.toolbar);
    node.append(...controls);
    return node;
};

const numeric = (
    name,
    value,
    limits = {},
) =>
{
    const input = Input(value, InputType.number);
    input.setAttribute(DomAttr.ariaLabel, name);
    input.classList.add(theme.number);
    input.step = limits.step ?? format.step;
    if (limits.min !== undefined)
    {
        input.min = limits.min;
    }
    if (limits.max !== undefined)
    {
        input.max = limits.max;
    }
    return input;
};

const check = (
    name,
    selected,
    change,
) =>
{
    const input = Input('', InputType.checkbox);
    input.className = theme.check;
    input.checked = selected;
    input.setAttribute(DomAttr.ariaLabel, name);
    input.addEventListener(DomEvent.Change, () => change(input.checked));
    return input;
};

const picker = (
    name,
    choices,
    value,
    change,
) =>
{
    const control = Select(options(choices), value);
    control.addEventListener(DomEvent.Change, () => change(control.value));
    return Field(name, control);
};

const dataTable = headers =>
{
    const node = El(DomTag.Table, theme.table);
    const head = El(DomTag.TableHead);
    const row = El(DomTag.TableRow);
    const body = El(DomTag.TableBody);
    for (const heading of headers)
    {
        const cell = El(DomTag.TableHeaderCell);
        cell.append(heading);
        row.append(cell);
    }
    head.append(row);
    node.append(head, body);
    return { node, body };
};

const addRow = (body, cells) =>
{
    const row = El(DomTag.TableRow);
    for (const value of cells)
    {
        const cell = El(DomTag.TableCell);
        cell.append(value);
        row.append(cell);
    }
    body.append(row);
    return row;
};

const differences = (rows, headers = table.columns.parts) =>
{
    const { node, body } = dataTable(headers);
    for (const entry of rows)
    {
        addRow(body, [
            entry.name,
            number(entry.current),
            number(entry.proposed),
            delta(entry.change),
        ]);
    }
    return node;
};

const queryBox = (value, change) =>
{
    const input = Input(value, InputType.search);
    input.placeholder = words.search;
    input.setAttribute(DomAttr.ariaLabel, words.search);
    input.addEventListener(DomEvent.Input, () => change(input.value));
    return input;
};

/** Reusable controls for the balance document. */
export const BalanceControls = {
    css,
    words,
    format,
    number,
    sign,
    div,
    label,
    note,
    title,
    options,
    tone,
    delta,
    action,
    bar,
    numeric,
    check,
    picker,
    dataTable,
    addRow,
    differences,
    queryBox,
};
