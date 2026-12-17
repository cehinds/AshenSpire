// A colour: a picker for #rrggbb and a text box for anything else CSS reads (rgba(), a name).
import { El, TextInput } from '../dom.js';
import { FormatFieldInput } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import config from './colorText.json' with { type: 'json' };

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const { pickerType, pickerFallback } = config;

export class ColorTextRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const text = FormatFieldInput(value);
        const picker = El(DomTag.Input, {
            className: this.classes.colorPicker,
            attributes: {
                type: pickerType,
            },
        });
        picker.value = HEX_COLOR.test(text)
            ? text
            : pickerFallback;
        const box = TextInput(
            text,
            (typed) =>
            {
                picker.value = HEX_COLOR.test(typed)
                    ? typed
                    : picker.value;
                context.onChange(typed);
            },
            { className: this.classes.control },
        );
        picker.addEventListener(DomEvent.Input, () =>
        {
            box.value = picker.value;
            context.onChange(picker.value);
        });
        return El(
            DomTag.Div,
            { className: this.classes.colorText },
            [
                picker,
                box,
            ],
        );
    }
}
