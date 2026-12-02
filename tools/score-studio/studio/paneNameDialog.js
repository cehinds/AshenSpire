// A small modal that asks for one name; resolves the trimmed name, or null when cancelled.
import paneTable from './paneActions.json' with { type: 'json' };

const dialogConfig = paneTable.nameDialog;
const CLOSE_EVENT = 'close';
const FORM_METHOD = 'dialog';

function renderElement(doc, tag, className, text = '')
{
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function renderButton(doc, value, text, className)
{
    const button = renderElement(
        doc,
        dialogConfig.buttonTag,
        className,
        text,
    );
    button.value = value;
    return button;
}

function renderForm(doc, texts, input)
{
    const form = doc.createElement(dialogConfig.formTag);
    form.method = FORM_METHOD;
    const label = renderElement(
        doc,
        dialogConfig.labelTag,
        dialogConfig.labelClass,
        texts.label,
    );
    label.append(input);
    const actions = renderElement(
        doc,
        dialogConfig.blockTag,
        dialogConfig.actionsClass,
    );
    actions.append(
        renderButton(
            doc,
            dialogConfig.cancelValue,
            texts.cancelText,
            dialogConfig.buttonClass,
        ),
        renderButton(
            doc,
            dialogConfig.confirmValue,
            texts.confirmText,
            dialogConfig.primaryClass,
        ),
    );
    form.append(
        renderElement(
            doc,
            dialogConfig.headingTag,
            '',
            texts.heading,
        ),
        renderElement(
            doc,
            dialogConfig.blockTag,
            dialogConfig.noteClass,
            texts.note,
        ),
        label,
        actions,
    );
    return form;
}

/** Asks for a name in a modal; texts has heading, note, label, confirmText, cancelText. */
export function AskName(doc, texts, initial)
{
    return new Promise(resolve =>
    {
        const dialog = renderElement(doc, dialogConfig.dialogTag, dialogConfig.dialogClass);
        const input = doc.createElement(dialogConfig.inputTag);
        input.value = initial;
        input.maxLength = dialogConfig.maxLength;
        dialog.append(renderForm(doc, texts, input));
        dialog.addEventListener(CLOSE_EVENT, () =>
        {
            const confirmed = dialog.returnValue === dialogConfig.confirmValue;
            const name = input.value.trim();
            dialog.remove();
            resolve(confirmed && name
                ? name
                : null);
        });
        doc.body.append(dialog);
        dialog.showModal();
        input.focus();
        input.select();
    });
}
