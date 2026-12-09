// Small modal dialogs for the Studio: render helpers and one promise-returning show.
// Confirmations are modals; each dialog's words live in its own studioText area.
import kitTable from './dialogKit.json' with { type: 'json' };
import { InstallDialogFrame } from './studio/workspace/dialogs/dialogFrame.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './studio/kit/dom.js';

const {
    classes,
    inputTypes,
    values,
    selectors,
} = kitTable;

// Callers of the dialog kit keep these lowercase keys; the names come from the shared kit.
export const DialogTags = Object.freeze({
    button: DomTag.Button,
    div: DomTag.Div,
    span: DomTag.Span,
    p: DomTag.Paragraph,
    h3: DomTag.Heading3,
    dialog: DomTag.Dialog,
    form: DomTag.Form,
    input: DomTag.Input,
    label: DomTag.Label,
    fieldset: DomTag.FieldSet,
    legend: DomTag.Legend,
    select: DomTag.Select,
    option: DomTag.Option,
});
const events = Object.freeze({
    close: DomEvent.Close,
    change: DomEvent.Change,
    input: DomEvent.Input,
    keydown: DomEvent.KeyDown,
    click: DomEvent.Click,
});

export const DialogClasses = Object.freeze({ ...classes });
export const DialogValues = Object.freeze({ ...values });
export const DialogInputTypes = Object.freeze({
    text: InputType.text,
    file: InputType.file,
    button: InputType.button,
    checkbox: InputType.checkbox,
    ...inputTypes,
});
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
        tag: DomTag.Button,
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
        tag: DomTag.Div,
        className: classes.actions,
    }, buttons);
}

export function RenderHeading(label)
{
    return Render({
        tag: DomTag.Heading3,
        textContent: label,
    });
}

export function RenderNote(note)
{
    return Render({
        tag: DomTag.Paragraph,
        className: classes.note,
        textContent: note,
    });
}

/** The dialog element holding one form with the children. */
export function RenderDialog(children)
{
    const form = Render({
        tag: DomTag.Form,
        method: kitTable.dialogMethod,
    }, children);
    return Render({
        tag: DomTag.Dialog,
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
        tag: DomTag.Input,
        type: inputTypes.text,
        name,
        required: true,
        maxLength: kitTable.nameMaxLength,
        placeholder,
        autocomplete: kitTable.autocomplete,
        value,
    });
    const caption = Render({
        tag: DomTag.Span,
        textContent: label,
    });
    return Render({
        tag: DomTag.Label,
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
        tag: DomTag.Input,
        type: inputTypes.search,
        placeholder,
        autocomplete: kitTable.autocomplete,
    });
    input.addEventListener(DomEvent.Input, () => onInput(input.value));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
        }
    });
    const caption = Render({
        tag: DomTag.Span,
        textContent: label,
    });
    return Render({
        tag: DomTag.Label,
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
        tag: DomTag.Select,
        name,
        className: classes.select,
    }, options.map((option) => Render({
        tag: DomTag.Option,
        value: option.value,
        textContent: option.label,
    })));
    if (options.some((option) => option.value === value))
    {
        select.value = value;
    }
    const caption = Render({
        tag: DomTag.Span,
        textContent: label,
    });
    return Render({
        tag: DomTag.Label,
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
        tag: DomTag.Input,
        type: inputTypes.radio,
        name,
        value,
        checked,
        disabled: Boolean(disabledReason),
    });
    const words = Render({
        tag: DomTag.Span,
        textContent: label,
    });
    const choice = Render({
        tag: DomTag.Label,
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
        dialog.addEventListener(DomEvent.Close, () =>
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
    control.closest(DomTag.Dialog)?.close();
}

export const DialogEvents = events;
