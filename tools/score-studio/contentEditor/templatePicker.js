// The New button above the entry list and its inline row: template, new id, Create and Cancel.
import { Button, El, TextInput } from './dom.js';

const ARIA_LABEL = 'aria-label';
const CREATE_KEY = 'Enter';
const CANCEL_KEY = 'Escape';

export class TemplatePicker
{
    // `onCreate(templateId, id)` resolves to true when the entry was made and the row may close.
    constructor({ host, ui, onCreate })
    {
        this.host = host;
        this.classes = ui.classes;
        this.text = ui.text.templates;
        this.onCreate = onCreate;
        this.templates = null;
    }

    // Shows the New button for `templates`, or nothing when the section has none.
    Render(templates)
    {
        this.templates = templates;
        if (!templates)
        {
            this.host.replaceChildren();
            return;
        }
        const { newButton, newTitle } = this.text;
        const open = () => this.Open();
        this.host.replaceChildren(Button(newButton, this.classes.newButton, open, newTitle));
    }

    TemplateSelect()
    {
        const options = this.templates.TemplateIds().map((templateId) =>
        {
            return El('option', {
                text: templateId,
                title: this.templates.Note(templateId),
                attributes: { value: templateId },
            });
        });
        const select = El('select', { className: this.classes.templateSelect }, options);
        select.setAttribute(ARIA_LABEL, this.text.pickerLabel);
        return select;
    }

    IdInput(onKey)
    {
        const input = TextInput('', () => {}, { className: this.classes.newId });
        input.placeholder = this.text.idPlaceholder;
        input.setAttribute(ARIA_LABEL, this.text.idPlaceholder);
        input.addEventListener('keydown', onKey);
        return input;
    }

    Open(onCreate = this.onCreate)
    {
        const select = this.TemplateSelect();
        const create = () => this.Create(select.value, input, onCreate);
        const cancel = () => this.Render(this.templates);
        const input = this.IdInput((event) =>
        {
            const actions = {
                [CREATE_KEY]: create,
                [CANCEL_KEY]: cancel,
            };
            actions[event.key]?.();
        });
        const {
            pickerLabel,
            create: createText,
            createTitle,
            cancel: cancelText,
        } = this.text;
        this.host.replaceChildren(El('div', { className: this.classes.newRow }, [
            El('label', { className: this.classes.templateLabel, text: pickerLabel }),
            select,
            input,
            Button(createText, this.classes.primaryButton, create, createTitle),
            Button(cancelText, this.classes.button, cancel),
        ]));
        input.focus();
    }

    async Create(templateId, input, onCreate = this.onCreate)
    {
        const made = await onCreate(templateId, input.value);
        if (made)
        {
            this.Render(this.templates);
            return;
        }
        input.focus();
    }
}
