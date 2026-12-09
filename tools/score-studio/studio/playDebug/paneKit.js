// The small builders the debugger's panes share: a pane root that tidies up after itself, a
// button, a note, a one-line row and a text box with suggestions.
import config from './playWatch.json' with { type: 'json' };
import {
    DomEvent,
    KeyName,
    DomTag,
    InputType,
    DomAttr,
} from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';

const { classes } = config;
const LIST_ATTRIBUTE = 'list';
const CLASS_JOIN = ' ';
const LIST_ID_PREFIX = 'dbg-list-';
let nextListNumber = 1;

/** A pane root; `dispose()` runs when the pane closes (the host calls Dispose). */
export function PaneRoot(dispose)
{
    const root = El(DomTag.Div, classes.pane);
    root.Dispose = dispose;
    return root;
}

/** A button with a tip that runs `press` when clicked. */
export function PaneButton(label, tip, press)
{
    const button = El(DomTag.Button, classes.tool, label);
    button.type = InputType.button;
    button.title = tip;
    button.setAttribute(DomAttr.ariaLabel, tip);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        press(event);
    });
    return button;
}

/** The class names that are set, as one class attribute value. */
export function Classes(...names)
{
    return names
        .filter(Boolean)
        .join(CLASS_JOIN);
}

/** A line of quiet text. */
export function PaneNote(text, extraClass)
{
    return El(DomTag.Div, Classes(classes.note, extraClass), text);
}

/** A one-line row: a label on the left and a value on the right. */
export function PaneRow(label, value, extraClass)
{
    const row = El(DomTag.Div, Classes(classes.row, extraClass));
    row.append(El(DomTag.Span, classes.label, label), El(DomTag.Span, classes.value, value));
    return row;
}

/** A text box; with `suggestions` (a function) it offers those values as you type. */
export function PaneInput(placeholder, suggestions)
{
    const input = El(DomTag.Input, classes.input);
    input.type = InputType.text;
    input.placeholder = placeholder;
    if (!suggestions)
    {
        return input;
    }
    const list = El(DomTag.DataList);
    list.id = `${LIST_ID_PREFIX}${nextListNumber}`;
    nextListNumber += 1;
    input.setAttribute(LIST_ATTRIBUTE, list.id);
    input.addEventListener(DomEvent.Focus, () =>
    {
        list.replaceChildren(...suggestions().map((value) =>
        {
            const option = El(DomTag.Option);
            option.value = value;
            return option;
        }));
    });
    input.Datalist = list;
    return input;
}

/** A number box. */
export function PaneNumber(placeholder)
{
    const input = PaneInput(placeholder);
    input.setAttribute(DomAttr.type, InputType.number);
    return input;
}

/** Runs `press` when Enter is pressed in the box. */
export function OnEnter(input, press)
{
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            press();
        }
    });
}

/** Adds the controls to the parent; a text box with suggestions brings its list along. */
export function AppendControls(parent, ...controls)
{
    controls.forEach((control) => parent.append(control, ...(control.Datalist
        ? [control.Datalist]
        : [])));
}
