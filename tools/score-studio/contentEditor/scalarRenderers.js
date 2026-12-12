// Renderers for one value: a number, a line or block of text, or a checkbox (dropdowns: formKit/).
import { El, TextInput } from './dom.js';
import { FormatFieldInput, ParseFieldInput } from './fieldPaths.js';
import { BindNumberInput } from './formKit/numberInput.js';
import { FieldRenderer, NUMBER_TYPE, TEXT_TYPE } from './fieldRenderer.js';
import { DomTag, InputType } from '../studio/kit/dom.js';

const BLANK_KEY = 'blankIs';

export class ScalarRenderer extends FieldRenderer
{
    constructor(ui, registry, valueType)
    {
        super(ui, registry);
        this.valueType = valueType;
    }

    Control(field, value, context)
    {
        if (this.valueType === NUMBER_TYPE)
        {
            return this.NumberControl(field, value, context);
        }
        const options = {
            ...this.InputOptions(field, context),
            type: this.valueType,
        };
        const input = TextInput(FormatFieldInput(value), (text) =>
        {
            this.Accept(field, input, text, context);
        }, options);
        input.placeholder = field.compact
            ? field.label
            : field.placeholder ?? '';
        return input;
    }

    // A number box keeps its text while typing and writes once it settles (formKit/numberInput.js).
    NumberControl(field, value, context)
    {
        const options = this.InputOptions(field, context);
        const input = TextInput(FormatFieldInput(undefined), () => {}, options);
        const allowBlank = Object.hasOwn(field, BLANK_KEY) || Boolean(field.omitEmpty);
        BindNumberInput(input, {
            settings: this.ui.formKit.numberInput,
            value: Number.isFinite(value)
                ? value
                : undefined,
            step: field.step,
            allowBlank,
            onCommit: (text) => this.Accept(field, input, text, context),
        });
        input.placeholder = field.compact
            ? field.label
            : field.placeholder ?? FormatFieldInput(undefined);
        this.ApplyRange(field, input);
        return input;
    }

    // A number field may name a `min` and `max`; the box shows them and its spinner stays inside.
    ApplyRange(field, input)
    {
        if (this.valueType !== NUMBER_TYPE)
        {
            return;
        }
        const { min, max } = field;
        if (min !== undefined)
        {
            input.min = String(min);
        }
        if (max !== undefined)
        {
            input.max = String(max);
        }
    }

    Accept(field, input, text, context)
    {
        const parsed = ParseFieldInput(this.valueType, text);
        const isBlank = String(text).trim() === '';
        // A field with `blankIs` saves that value when emptied, such as null for "no limit".
        if (isBlank && Object.hasOwn(field, BLANK_KEY))
        {
            input.classList.remove(this.classes.invalid);
            context.onChange(field[BLANK_KEY]);
            return;
        }
        const isBadNumber = this.valueType === NUMBER_TYPE
            && parsed === undefined
            && !(isBlank && field.omitEmpty);
        input.classList.toggle(this.classes.invalid, isBadNumber);
        if (isBadNumber)
        {
            return;
        }
        const keepBlankText = parsed === undefined && !field.omitEmpty;
        context.onChange(keepBlankText
            ? String(text)
            : parsed);
    }
}

export class TextRenderer extends ScalarRenderer
{
    constructor(ui, registry)
    {
        super(ui, registry, TEXT_TYPE);
    }

    Control(field, value, context)
    {
        if (!field.multiline)
        {
            return super.Control(field, value, context);
        }
        const text = FormatFieldInput(value);
        const area = El(DomTag.TextArea, {
            className: this.classes.control,
            attributes: {
                rows: String(this.TextRows(text)),
            },
            on: {
                input: () => this.Accept(field, area, area.value, context),
            },
        });
        area.value = text;
        return area;
    }
}

export class BooleanRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const box = El(DomTag.Input, {
            attributes: {
                type: InputType.checkbox,
            },
            on: {
                change: () => context.onChange(box.checked),
            },
        });
        // `default` is what a missing key means, as a category without `on` is on.
        const shown = value ?? field.default;
        box.checked = shown === true;
        return El(
            DomTag.Span,
            { className: this.classes.booleanToggle },
            [box],
        );
    }
}
