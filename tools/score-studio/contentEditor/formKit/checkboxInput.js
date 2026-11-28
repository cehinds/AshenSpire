// A true/false field as a checkbox; a field that may be left out drops the key when unticked.
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';

const CHECKBOX_TYPE = 'checkbox';

export class BooleanRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const checkbox = El('input', {
            className: this.classes.checkbox,
            attributes: {
                type: CHECKBOX_TYPE,
            },
            on: {
                change: () => context.onChange(this.Value(field, checkbox.checked)),
            },
        });
        checkbox.checked = value === true;
        return checkbox;
    }

    Value(field, checked)
    {
        const omit = !checked && field.omitEmpty;
        return omit
            ? undefined
            : checked;
    }
}
