// The small parts the inspector's header and sections share: a value dropdown, a ⋮ button,
// an undo toast and the empty states. Plain element builders; no state of their own.
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { UndoLast } from '../../history.js';
import { ApplyFieldValue } from './cardFieldEdits.js';
import { El } from '../kit/el.js';
import { MakeComponent } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';

const { classes, tags, attributes } = inspector;
const UNDO_TEXT = 'workspaceInspector.section.undo';
const SEARCH_TEXT = 'workspaceInspector.header.searchField';
const CHANGED_TEXT = 'workspaceInspector.basics.changed';

/** A dropdown button showing its value; the click calls open(button). */
export function ValueButton(text, title, open)
{
    const button = MakeComponent(classes.dropdown);
    button.textContent = text;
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
    const chip = El(tags.span, classes.cp, text);
    chip.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
    return chip;
}

/** A disabled dropdown button for a value Studio shows but does not edit; its tip says so. */
export function LockedButton(text, tip)
{
    const button = ValueButton(
        text,
        `${tip} · ${StudioText(kit.textKeys.notWired)}`,
        () => undefined,
    );
    button.disabled = true;
    return button;
}

/** The + Add link of a section label; the click calls open(link). */
export function AddLink(text, title, open)
{
    const add = El(tags.span, classes.addLink, text);
    add.dataset[attributes.menu] = attributes.menuValue;
    add.title = title;
    add.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        open(add);
    });
    return add;
}

/** Says what changed, with an Undo that steps Studio's history back. */
export function ToastWithUndo(message)
{
    WorkspaceToast(message, {
        label: StudioText(UNDO_TEXT),
        run: UndoLast,
    });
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
        },
    );
}

/** The one-line empty state inside a section. */
export function EmptyLine(text)
{
    return El(tags.div, classes.empty, text);
}

/** A muted line of help inside a section. */
export function MutedLine(text)
{
    return El(tags.div, classes.muted, text);
}

function wordsOfValue(row, value)
{
    const picked = row.choices.find((choice) => choice.value === value);
    return picked?.label ?? String(value);
}

/** Opens the field's picker; the pick goes to Studio as one undoable edit, and a toast says so. */
export function PickAndApply(anchor, card, row)
{
    PickField(anchor, row, (value) =>
    {
        ApplyFieldValue(card.id, row.id, value);
        ToastWithUndo(StudioText(CHANGED_TEXT, {
            field: row.label,
            value: wordsOfValue(row, value),
        }));
    });
}
