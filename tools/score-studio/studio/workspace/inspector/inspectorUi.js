// The small parts the inspector's header and sections share: a value dropdown, a ⋮ button,
// an undo toast and the empty states. Plain element builders; no state of their own.
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
} from '../../kit/dom.js';
import { UndoLast } from '../../history.js';
import { ApplyFieldValue } from './cardFieldEdits.js';
import { El } from '../kit/el.js';
import { MakeActivatable } from '../kit/activatable.js';
import { MakeComponent } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { RuleActionOptions } from './ruleLinkAction.js';

const { classes, attributes, glyphs } = inspector;
const UNDO_TEXT = 'workspaceInspector.section.undo';
const SEARCH_TEXT = 'workspaceInspector.header.searchField';
const CHANGED_TEXT = 'workspaceInspector.basics.changed';

/** A dropdown button showing its value (with the caret when asked); the click calls open(button). */
export function ValueButton(text, title, open, withCaret = false)
{
    const button = MakeComponent(classes.dropdown);
    button.textContent = text;
    if (withCaret)
    {
        button.append(El(DomTag.Span, classes.caret, glyphs.view));
    }
    button.title = title;
    button.dataset[attributes.menu] = attributes.menuValue;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        open(button);
    });
    return button;
}

/** The header's CP chip; a click on it does not fold the Inspector. */
export function CpChip(text)
{
    const chip = El(DomTag.Span, classes.cp, text);
    chip.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    return chip;
}

/**
 * A disabled dropdown button for a value Studio shows but does not edit. Its tip says so; a click
 * toasts "name: reason" when it has a short name and a reason, else the plain not-available line.
 */
export function LockedButton(text, tip, why = null)
{
    const button = ValueButton(
        text,
        `${tip} · ${StudioText(kit.textKeys.notWired)}`,
        () => undefined,
    );
    button.disabled = true;
    if (why)
    {
        button.setAttribute(DomAttr.ariaLabel, why.name);
        button.dataset[kit.notWired.reasonDataKey] = why.reason;
    }
    return button;
}

/** The + Add link of a section label; the click calls open(link). */
export function AddLink(text, title, open)
{
    const add = El(DomTag.Span, classes.addLink, text);
    add.dataset[attributes.menu] = attributes.menuValue;
    add.title = title;
    MakeActivatable(add, title);
    add.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        open(add);
    });
    return add;
}

/** Says what changed, with an Undo that steps Studio's history back (or runs the given undo). */
export function ToastWithUndo(message, undo = UndoLast, settings = {})
{
    WorkspaceToast(
        message,
        {
            label: StudioText(UNDO_TEXT),
            run: undo,
        },
        settings,
    );
}

/** Opens the field's picker under the anchor; picking calls onPick(value). */
export function PickField(anchor, row, onPick)
{
    ValuePicker(
        anchor,
        row.choices,
        row.value,
        onPick,
        {
            placeholder: StudioText(SEARCH_TEXT, { field: row.label.toLowerCase() }),
            allowNumber: row.allowNumber,
            range: row.range,
            ...RuleActionOptions(row.id, row.value),
        },
    );
}

/** The one-line empty state inside a section. */
export function EmptyLine(text)
{
    return El(DomTag.Div, classes.empty, text);
}

/** A muted line of help inside a section. */
export function MutedLine(text)
{
    return El(DomTag.Div, classes.muted, text);
}

function wordsOfValue(row, value)
{
    const picked = row.choices.find((choice) => choice.value === value);
    return picked?.label ?? String(value);
}

/** Opens the field's picker; the pick goes to Studio as one undoable edit, and a toast says so. */
export function PickAndApply(anchor, card, row)
{
    PickField(anchor, row, value => CommitValue(card, row, value));
}

/** Uses one edit and undo path for pickers, number controls and pasted values. */
export function CommitValue(card, row, value)
{
    if (String(value) === String(row.value))
    {
        return;
    }
    ApplyFieldValue(card.id, row.id, value);
    ToastWithUndo(StudioText(CHANGED_TEXT, {
        field: row.label,
        value: wordsOfValue(row, value),
    }));
}
