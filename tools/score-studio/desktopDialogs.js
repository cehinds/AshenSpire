// Small DOM helpers and the confirm modal shared by the desktop app's own dialogs.
import { StudioText } from './studioText.js';

const CssClass = Object.freeze(
    {
        modal: 'studio-modal',
        button: 's-btn',
        primary: 's-btn-primary',
        actions: 'modal-actions',
        question: 'desktop-question',
    },
);
const ElementId = Object.freeze(
    {
        confirm: 'desktop-confirm-modal',
        confirmYes: 'desktop-confirm-yes',
    },
);
const CONFIRM_VALUE = 'confirm';
const CANCEL_VALUE = 'cancel';
const DIALOG_FORM_METHOD = 'dialog';

export const DialogClass = CssClass;

export function CreateElement(tag, className, text = '')
{
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

export function CreateButton(label, onClick, options = {})
{
    const classes = options.primary
        ? `${CssClass.button} ${CssClass.primary}`
        : CssClass.button;
    const button = CreateElement('button', classes, label);
    button.type = 'button';
    button.id = options.id ?? '';
    button.disabled = Boolean(options.disabled);
    button.title = options.title ?? '';
    button.addEventListener('click', onClick);
    return button;
}

/** A select over {value, label, selected} options that calls onChange(value). */
export function CreateSelect(id, options, onChange)
{
    const select = document.createElement('select');
    select.id = id;
    for (const option of options)
    {
        select.append(new Option(option.label, option.value, false, option.selected));
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

/** Resolves true when the owner confirms; Cancel and Escape resolve false. */
export function AskConfirm(question, yesLabel, cancelLabel)
{
    return new Promise((resolve) =>
    {
        const dialog = CreateElement('dialog', CssClass.modal);
        dialog.id = ElementId.confirm;
        const form = document.createElement('form');
        form.method = DIALOG_FORM_METHOD;
        const actions = CreateElement('div', CssClass.actions);
        const cancel = CreateElement('button', CssClass.button, cancelLabel);
        cancel.value = CANCEL_VALUE;
        const yes = CreateElement('button', `${CssClass.button} ${CssClass.primary}`, yesLabel);
        yes.value = CONFIRM_VALUE;
        yes.id = ElementId.confirmYes;
        actions.append(cancel, yes);
        form.append(CreateElement('p', CssClass.question, question), actions);
        dialog.append(form);
        dialog.addEventListener('close', () =>
        {
            resolve(dialog.returnValue === CONFIRM_VALUE);
            dialog.remove();
        });
        document.body.append(dialog);
        dialog.showModal();
    });
}

export function FailureMessage(error)
{
    return error?.message || StudioText('advancedSettings.unavailable');
}
