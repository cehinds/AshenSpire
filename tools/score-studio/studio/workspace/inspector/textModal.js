// The dialog that edits a card's words (the card's text, the upgraded text): a box that wraps,
// shows several lines and has the focus when it opens. Resolves the text, or null when cancelled.
import inspector from '../config/inspector.json' with { type: 'json' };
import { FormModal } from '../kit/modal.js';

const { modalBox } = inspector.text;
const TEXT_ROW_KEY = 'text';

// The dialog is built when FormModal is called, so the box is there by the next frame.
function tuneTextBox()
{
    requestAnimationFrame(() =>
    {
        const box = document.querySelector(modalBox.selector);
        if (!box)
        {
            return;
        }
        box.rows = modalBox.rows;
        Object.assign(box.style, modalBox.style);
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
    });
}

/** Opens the dialog with the words in a text box; spec is { title, confirm, label, value }. */
export async function EditWordsModal(spec)
{
    const pending = FormModal({
        title: spec.title,
        confirm: spec.confirm,
        rows: [
            {
                key: TEXT_ROW_KEY,
                label: spec.label,
                type: modalBox.rowType,
                value: spec.value,
            },
        ],
    });
    tuneTextBox();
    const result = await pending;
    return result
        ? result[TEXT_ROW_KEY]
        : null;
}
