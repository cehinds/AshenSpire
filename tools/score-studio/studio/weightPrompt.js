// A small modal that asks for a category, a name, or both, for the Weights menu.
// It resolves { choice, name } on confirm and null on Cancel or Escape.
import promptConfig from './weightPrompt.json' with { type: 'json' };
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const classes = promptConfig.classes;

function element(tag, properties = {})
{
    return Object.assign(document.createElement(tag), properties);
}

function labelled(labelText, control)
{
    const label = element(DomTag.Label, { className: classes.field });
    label.append(labelText, control);
    return label;
}

function categorySelect(options, selected)
{
    const select = element(DomTag.Select);
    for (const option of options)
    {
        select.append(element(DomTag.Option, {
            value: option.id,
            textContent: option.label,
        }));
    }
    select.value = selected ?? options[0]?.id;
    return select;
}

function actionsRow(dialog, texts)
{
    const actions = element(DomTag.Div, { className: classes.actions });
    const cancel = element(DomTag.Button, {
        type: InputType.button,
        className: classes.button,
        textContent: texts.cancelText,
    });
    cancel.addEventListener(DomEvent.Click, () => dialog.close());
    const confirm = element(DomTag.Button, {
        value: promptConfig.confirmValue,
        className: classes.primary,
        textContent: texts.confirmText,
    });
    actions.append(cancel, confirm);
    return actions;
}

// The controls the ask holds; either may be missing.
function askControls(ask)
{
    const select = ask.options
        ? categorySelect(ask.options, ask.selected)
        : null;
    const input = ask.nameLabel
        ? element(DomTag.Input, {
            type: InputType.text,
            value: ask.name ?? '',
        })
        : null;
    const fields = [
        select && labelled(ask.selectLabel, select),
        input && labelled(ask.nameLabel, input),
    ].filter(Boolean);
    return {
        select,
        input,
        fields,
    };
}

/**
 * Asks in a modal. texts: { heading, note, confirmText, cancelText }; ask: { options, selected,
 * selectLabel, nameLabel, name }. Resolves { choice, name } on confirm, else null.
 */
export function PromptWeightChoice(texts, ask = {})
{
    return new Promise((resolve) =>
    {
        const dialog = element(DomTag.Dialog, { className: classes.dialog });
        const form = element(DomTag.Form, { method: promptConfig.formMethod });
        const controls = askControls(ask);
        form.append(
            element(DomTag.Heading3, { textContent: texts.heading }),
            element(DomTag.Paragraph, {
                className: classes.note,
                textContent: texts.note,
            }),
            ...controls.fields,
            actionsRow(dialog, texts),
        );
        dialog.append(form);
        dialog.addEventListener(DomEvent.Close, () =>
        {
            const confirmed = dialog.returnValue === promptConfig.confirmValue;
            const answer = {
                choice: controls.select?.value ?? null,
                name: controls.input?.value.trim() ?? '',
            };
            const result = confirmed
                ? answer
                : null;
            dialog.remove();
            resolve(result);
        });
        document.body.append(dialog);
        dialog.showModal();
        (controls.input ?? controls.select)?.focus();
    });
}
