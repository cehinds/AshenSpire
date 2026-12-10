// The New button above the entry list and its inline row: template, new id, Create and Cancel.
import { Button, El, TextInput } from './dom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import {
    DomTag,
    DomEvent,
    DomAttr,
} from '../studio/kit/dom.js';

const CREATE_KEY = 'Enter';
const CANCEL_KEY = 'Escape';

export class TemplatePicker
{
    // `onCreate(templateId, id)` resolves to true when the entry was made and the row may close.
    // `idPrefix` is what the section puts before every new id, named in the placeholder.
    constructor({
        host,
        ui,
        idPrefix,
        keyParts = [],
        onCreate,
    })
    {
        this.keyParts = keyParts;
        this.host = host;
        this.idPrefix = idPrefix;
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
            return El(DomTag.Option, {
                text: templateId,
                title: this.templates.Note(templateId),
                attributes: { value: templateId },
            });
        });
        const select = El(DomTag.Select, { className: this.classes.templateSelect }, options);
        select.setAttribute(DomAttr.ariaLabel, this.text.pickerLabel);
        return select;
    }

    IdInput(onKey)
    {
        const input = TextInput('', () => {}, { className: this.classes.newId });
        const placeholder = this.idPrefix
            ? FillTemplate(this.text.prefixedIdPlaceholder, { prefix: this.idPrefix })
            : this.text.idPlaceholder;
        input.placeholder = placeholder;
        input.setAttribute(DomAttr.ariaLabel, placeholder);
        input.addEventListener(DomEvent.KeyDown, onKey);
        return input;
    }

    Open()
    {
        const select = this.TemplateSelect();
        const partInputs = this.PartInputs();
        const create = () => this.Create(select.value, input, partInputs);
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
        this.host.replaceChildren(El(DomTag.Div, { className: this.classes.newRow }, [
            El(DomTag.Label, { className: this.classes.templateLabel, text: pickerLabel }),
            select,
            ...Object.values(partInputs),
            input,
            Button(createText, this.classes.primaryButton, create, createTitle),
            Button(cancelText, this.classes.button, cancel),
        ]));
        input.focus();
    }

    // One input per extra part of a composite key, such as the class of a piece of armour.
    PartInputs()
    {
        const inputs = this.keyParts.map((part) =>
        {
            const input = TextInput('', () => {}, { className: this.classes.newId });
            input.placeholder = part;
            input.setAttribute(DomAttr.ariaLabel, part);
            return [part, input];
        });
        return Object.fromEntries(inputs);
    }

    async Create(templateId, input, partInputs = {})
    {
        const values = Object.fromEntries(Object.entries(partInputs)
            .map(([part, partInput]) => [part, partInput.value]));
        const made = await this.onCreate(templateId, input.value, values);
        if (made)
        {
            this.Render(this.templates);
            return;
        }
        input.focus();
    }
}
