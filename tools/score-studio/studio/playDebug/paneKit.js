// The small builders the debugger's panes share: a pane root that tidies up after itself, a
// button, a note, a one-line row and a text box with suggestions.
import config from './playWatch.json' with { type: 'json' };
import { DomEvent, KeyName } from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';

const { classes, tags } = config;
const LIST_ATTRIBUTE = 'list';
const TYPE_ATTRIBUTE = 'type';
const NUMBER_TYPE = 'number';
const TEXT_TYPE = 'text';
const CLASS_JOIN = ' ';
const ARIA_LABEL = 'aria-label';
const LIST_ID_PREFIX = 'dbg-list-';
let nextListNumber = 1;

/** A pane root; `dispose()` runs when the pane closes (the host calls Dispose). */
export function PaneRoot(dispose)
{
    const root = El(tags.div, classes.pane);
    root.Dispose = dispose;
    return root;
}

/** A button with a tip that runs `press` when clicked. */
export function PaneButton(label, tip, press)
{
    const button = El(tags.button, classes.tool, label);
    button.type = tags.button;
    button.title = tip;
    button.setAttribute(ARIA_LABEL, tip);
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
    return El(tags.div, Classes(classes.note, extraClass), text);
}

/** A one-line row: a label on the left and a value on the right. */
export function PaneRow(label, value, extraClass)
{
    const row = El(tags.div, Classes(classes.row, extraClass));
    row.append(El(tags.span, classes.label, label), El(tags.span, classes.value, value));
    return row;
}

/** A text box; with `suggestions` (a function) it offers those values as you type. */
export function PaneInput(placeholder, suggestions)
{
    const input = El(tags.input, classes.input);
    input.type = TEXT_TYPE;
    input.placeholder = placeholder;
    if (!suggestions)
    {
        return input;
    }
    const list = El(tags.datalist);
    list.id = `${LIST_ID_PREFIX}${nextListNumber}`;
    nextListNumber += 1;
    input.setAttribute(LIST_ATTRIBUTE, list.id);
    input.addEventListener(DomEvent.Focus, () =>
    {
        list.replaceChildren(...suggestions().map((value) =>
        {
            const option = El(tags.option);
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
    input.setAttribute(TYPE_ATTRIBUTE, NUMBER_TYPE);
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
