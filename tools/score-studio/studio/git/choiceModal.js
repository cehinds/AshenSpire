// A modal that asks one question and resolves the value of the button pressed. Escape, or closing
// it any other way, answers the cancel value. Never inline: the page behind stays untouched.
import table from './branchSwitch.json' with { type: 'json' };

const MODAL = table.modal;
const CANCEL = table.choices.cancel;

function makeButton(documentRef, choice)
{
    const button = documentRef.createElement(MODAL.buttonTag);
    button.value = choice.value;
    button.className = choice.primary
        ? MODAL.primaryClass
        : MODAL.buttonClass;
    button.textContent = choice.text;
    return button;
}

function makeForm(documentRef, { heading, note, choices })
{
    const form = documentRef.createElement(MODAL.formTag);
    form.method = MODAL.formMethod;
    const title = documentRef.createElement(MODAL.headingTag);
    title.textContent = heading;
    const paragraph = documentRef.createElement(MODAL.noteTag);
    paragraph.className = MODAL.noteClass;
    paragraph.textContent = note;
    const actions = documentRef.createElement(MODAL.blockTag);
    actions.className = MODAL.actionsClass;
    choices.forEach((choice) => actions.append(makeButton(documentRef, choice)));
    form.append(title, paragraph, actions);
    return form;
}

/** request: { heading, note, choices: [{ value, text, primary }] }. Resolves a choice value. */
export function AskChoice(documentRef, request)
{
    return new Promise((resolve) =>
    {
        const dialog = documentRef.createElement(MODAL.dialogTag);
        dialog.className = MODAL.dialogClass;
        dialog.append(makeForm(documentRef, request));
        dialog.addEventListener(MODAL.closeEvent, () =>
        {
            const known = request.choices.some((choice) => choice.value === dialog.returnValue);
            dialog.remove();
            resolve(known
                ? dialog.returnValue
                : CANCEL);
        });
        documentRef.body.append(dialog);
        dialog.showModal();
    });
}
