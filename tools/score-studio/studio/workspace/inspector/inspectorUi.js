// The small parts the inspector's header and sections share: a value dropdown, a ⋮ button,
// an undo toast and the empty states. Plain element builders; no state of their own.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { UndoLast } from '../../history.js';
import { El } from '../kit/el.js';
import { MakeComponent } from '../kit/components.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';

const { classes, tags, attributes } = inspector;
const UNDO_TEXT = 'workspaceInspector.section.undo';
const SEARCH_TEXT = 'workspaceInspector.header.searchField';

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
