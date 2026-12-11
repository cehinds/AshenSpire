// `boxSpacing`: a mode (all, axis or sides) and only that mode's number inputs, stored as one
// object { mode, unit, all, x, y, top, right, bottom, left }. A blank input inherits; the unit
// choices come from the field's `units`. A field's `legacy` maps sides to the older number keys.
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { GetFieldValue } from '../fieldPaths.js';
import words from './boxSpacing.json' with { type: 'json' };

const { classes } = words;

// An older save keeps the sides in separate keys of the entry; show them as sides mode.
function storedSpacing(field, value, context)
{
    if (value instanceof Object)
    {
        return value;
    }
    const entry = context.entryValue?.() ?? {};
    const sides = Object.entries(field.legacy ?? {}).map(([side, path]) =>
    {
        return [side, GetFieldValue(entry, path)];
    });

    return {
        [words.modeKey]: words.defaultMode,
        ...Object.fromEntries(sides),
    };
}

export class BoxSpacingRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const stored = storedSpacing(field, value, context);
        const mode = stored[words.modeKey] ?? words.defaultMode;
        const write = (changes) =>
        {
            context.onChange({
                ...stored,
                ...changes,
            });
            context.refresh();
        };
        const parts = [
            this.ModeSelect(mode, write),
            ...words.modeKeys[mode].map((key) => this.ValueInput(key, stored, write)),
        ];
        if (field.units?.length)
        {
            parts.push(this.UnitSelect(field.units, stored, write));
        }

        return El(DomTag.Div, { className: classes.wrap }, parts);
    }

    ModeSelect(mode, write)
    {
        const select = El(
            DomTag.Select,
            {
                className: [this.classes.control, classes.mode].join(words.classJoin),
                title: words.words.modeHint,
                on: {
                    change: () => write({ [words.modeKey]: select.value }),
                },
            },
            words.modes.map((name) => Option(name, name)),
        );
        select.value = mode;

        return select;
    }

    ValueInput(key, stored, write)
    {
        const input = El(DomTag.Input, {
            className: [this.classes.control, classes.value].join(words.classJoin),
            title: [words.words[key], words.words.valueHint].join(words.hintJoin),
            attributes: {
                type: words.numberType,
                placeholder: words.words[key],
                min: words.input.min,
                step: words.input.step,
            },
        });
        input.value = stored[key] ?? words.blank;
        input.addEventListener(DomEvent.Change, () =>
        {
            const text = input.value.trim();

            write({ [key]: text === words.blank ? words.blank : Number(text) });
        });

        return input;
    }

    UnitSelect(units, stored, write)
    {
        const select = El(
            DomTag.Select,
            {
                className: this.classes.control,
                on: {
                    change: () => write({ [words.unitKey]: select.value }),
                },
            },
            units.map((unit) => Option(unit, unit)),
        );
        select.value = stored[words.unitKey] ?? units[0];

        return select;
    }
}
