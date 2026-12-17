// A small confirmation modal for deck changes; the answer is true only for the confirm button.
import { DomTag, DomEvent } from './studio/kit/dom.js';

const DIALOG_CLASS = 'studio-modal';
const NOTE_CLASS = 'studio-muted';
const ACTIONS_CLASS = 'modal-actions';
const BUTTON_CLASS = 's-btn';
const PRIMARY_CLASS = 's-btn s-btn-primary';
const CONFIRM_VALUE = 'confirm';
const CANCEL_VALUE = 'cancel';
const FORM_METHOD = 'dialog';

function renderButton(documentRef, value, text, className)
{
    const button = documentRef.createElement(DomTag.Button);
    button.value = value;
    button.className = className;
    button.textContent = text;
    return button;
}

function renderForm(documentRef, { heading, note, confirmText, cancelText })
{
    const form = documentRef.createElement(DomTag.Form);
    form.method = FORM_METHOD;
    const title = documentRef.createElement(DomTag.Heading3);
    title.textContent = heading;
    const paragraph = documentRef.createElement(DomTag.Paragraph);
    paragraph.className = NOTE_CLASS;
    paragraph.textContent = note;
    const actions = documentRef.createElement(DomTag.Div);
    actions.className = ACTIONS_CLASS;
    actions.append(
        renderButton(documentRef, CANCEL_VALUE, cancelText, BUTTON_CLASS),
        renderButton(documentRef, CONFIRM_VALUE, confirmText, PRIMARY_CLASS),
    );
    form.append(title, paragraph, actions);
    return form;
}

/** Asks one question in a modal; resolves true when the owner confirms. */
export function ConfirmDeckChange(documentRef, texts)
{
    return new Promise((resolve) =>
    {
        const dialog = documentRef.createElement(DomTag.Dialog);
        dialog.className = DIALOG_CLASS;
        dialog.append(renderForm(documentRef, texts));
        dialog.addEventListener(DomEvent.Close, () =>
        {
            const confirmed = dialog.returnValue === CONFIRM_VALUE;
            dialog.remove();
            resolve(confirmed);
        });
        documentRef.body.append(dialog);
        dialog.showModal();
    });
}
