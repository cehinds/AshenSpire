// Small modal dialogs for the Studio: render helpers and one promise-returning show.
// Confirmations are modals; each dialog's words live in its own studioText area.
import kitTable from './dialogKit.json' with { type: 'json' };
import { InstallDialogFrame } from './studio/workspace/dialogs/dialogFrame.js';

const {
    classes,
    tags,
    inputTypes,
    values,
    selectors,
    events,
    keys,
} = kitTable;

export const DialogClasses = Object.freeze({ ...classes });
export const DialogValues = Object.freeze({ ...values });
export const DialogTags = Object.freeze({ ...tags });
export const DialogInputTypes = Object.freeze({ ...inputTypes });
export const DialogSelectors = Object.freeze({ ...selectors });
export const DialogNameMaxLength = kitTable.nameMaxLength;

// On the workspace page every modal dialog takes the mockup's frame; elsewhere this does nothing.
InstallDialogFrame();

/** spec is { tag, ...properties }; the properties are set on the new element. */
export function Render(spec, children = [])
{
    const {
        tag,
        ...properties
    } = spec;
    const element = document.createElement(tag);
    Object.assign(element, properties);
    element.append(...children);
    return element;
}

export function RenderButton({
    label,
    value,
    primary = false,
    validates = true,
})
{
    return Render({
        tag: tags.button,
        value,
        textContent: label,
        className: primary
            ? classes.primaryButton
            : classes.button,
        formNoValidate: !validates,
    });
}

export function RenderActions(buttons)
{
    return Render({
        tag: tags.div,
        className: classes.actions,
    }, buttons);
}

export function RenderHeading(label)
{
    return Render({
        tag: tags.h3,
        textContent: label,
    });
}

export function RenderNote(note)
{
    return Render({
        tag: tags.p,
        className: classes.note,
        textContent: note,
    });
}

/** The dialog element holding one form with the children. */
export function RenderDialog(children)
{
    const form = Render({
        tag: tags.form,
        method: kitTable.dialogMethod,
    }, children);
    return Render({
        tag: tags.dialog,
        className: classes.dialog,
    }, [form]);
}

/** A labelled text field; the input is named `name` so FormData reads it. */
export function RenderNameField({
    name,
    label,
    placeholder,
    value = '',
})
{
    const input = Render({
        tag: tags.input,
        type: inputTypes.text,
        name,
        required: true,
        maxLength: kitTable.nameMaxLength,
        placeholder,
        autocomplete: kitTable.autocomplete,
        value,
    });
    const caption = Render({
        tag: tags.span,
        textContent: label,
    });
    return Render({
        tag: tags.label,
        className: classes.field,
    }, [
        caption,
        input,
    ]);
}

/** A labelled search box that filters a list as you type; it is not part of the form data. */
export function RenderSearchField({
    label,
    placeholder,
    onInput,
})
{
    const input = Render({
        tag: tags.input,
        type: inputTypes.search,
        placeholder,
        autocomplete: kitTable.autocomplete,
    });
    input.addEventListener(events.input, () => onInput(input.value));
    input.addEventListener(events.keydown, (event) =>
    {
        if (event.key === keys.enter)
        {
            event.preventDefault();
        }
    });
    const caption = Render({
        tag: tags.span,
        textContent: label,
    });
    return Render({
        tag: tags.label,
        className: classes.field,
    }, [
        caption,
        input,
    ]);
}

/** A labelled select; options are { value, label }. */
export function RenderSelectField({
    name,
    label,
    options,
    value = '',
})
{
    const select = Render({
        tag: tags.select,
        name,
        className: classes.select,
    }, options.map((option) => Render({
        tag: tags.option,
        value: option.value,
        textContent: option.label,
    })));
    if (options.some((option) => option.value === value))
    {
        select.value = value;
    }
    const caption = Render({
        tag: tags.span,
        textContent: label,
    });
    return Render({
        tag: tags.label,
        className: classes.field,
    }, [
        caption,
        select,
    ]);
}

/** A radio with its words; disabledReason, when given, disables it and shows on hover. */
export function RenderRadioChoice({
    name,
    value,
    label,
    checked = false,
    disabledReason = '',
})
{
    const radio = Render({
        tag: tags.input,
        type: inputTypes.radio,
        name,
        value,
        checked,
        disabled: Boolean(disabledReason),
    });
    const words = Render({
        tag: tags.span,
        textContent: label,
    });
    const choice = Render({
        tag: tags.label,
        className: classes.choice,
    }, [
        radio,
        words,
    ]);
    choice.title = disabledReason;
    return choice;
}

/** Resolves with { value, formData } when the dialog closes; Escape gives an empty value. */
export function ShowDialog(dialog)
{
    InstallDialogFrame();
    document.body.append(dialog);
    return new Promise((resolveDialog) =>
    {
        dialog.addEventListener(events.close, () =>
        {
            const formData = new FormData(dialog.querySelector(selectors.dialogForm));
            const { returnValue } = dialog;
            dialog.remove();
            resolveDialog({
                value: returnValue,
                formData,
            });
        });
        dialog.showModal();
    });
}

/** Closes the dialog that holds the control. */
export function CloseDialogOf(control)
{
    control.closest(tags.dialog)?.close();
}

export const DialogEvents = Object.freeze({ ...events });
