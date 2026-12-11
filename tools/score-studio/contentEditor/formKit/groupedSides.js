// `groupedSides`: a header value every side takes, and a fold of one override per side. It is
// stored as { unit, all, <side>... }; a blank side inherits `all`. A field names its `sides`,
// `units`, an older save's `modeKeys` and its `legacy` side-to-key paths.
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { GetFieldValue } from '../fieldPaths.js';
import {
    FillTemplate,
    HasOverrides,
    HeaderOf,
    NormalizeGrouped,
    SetAllSides,
    SetOneSide,
} from '../../engineAdapter.js';
import words from './groupedSides.json' with { type: 'json' };

const { classes, defaults } = words;
const unfolded = new Set();

function keysOf(field)
{
    return {
        sides: field.sides,
        allKey: defaults.allKey,
        modeKey: defaults.modeKey,
        modeKeys: field.modeKeys ?? {},
    };
}

// An older save keeps the sides in separate keys of the entry; read them as this value.
function storedGrouped(field, value, context)
{
    if (value instanceof Object)
    {
        return value;
    }
    const entry = context.entryValue?.() ?? {};

    return Object.fromEntries(Object.entries(field.legacy ?? {}).map(([side, path]) =>
    {
        return [side, GetFieldValue(entry, path)];
    }));
}

function numberOrBlank(text)
{
    const trimmed = text.trim();

    return trimmed === words.blank
        ? words.blank
        : Number(trimmed);
}

export class GroupedSidesRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const keys = keysOf(field);
        const grouped = NormalizeGrouped(storedGrouped(field, value, context), keys);
        const write = (next) =>
        {
            context.onChange(next);
            context.refresh();
        };
        const open = unfolded.has(field.path);
        const parts = [this.Header(field, grouped, keys, write, open)];
        if (open)
        {
            parts.push(this.Children(field, grouped, keys, write));
        }

        return El(DomTag.Div, { className: classes.wrap }, parts);
    }

    Header(field, grouped, keys, write, open)
    {
        const { value, mixed } = HeaderOf(grouped, keys);
        const parts = [
            this.FoldButton(field, open, write, grouped),
            this.NumberInput(value, mixed ? words.words.mixed : words.blank, (next) =>
            {
                write(SetAllSides(grouped, keys, next));
            }),
        ];
        if (field.units?.length)
        {
            parts.push(this.UnitSelect(field.units, grouped, write));
        }
        if (HasOverrides(grouped, keys))
        {
            parts.push(El(DomTag.Span, {
                className: classes.dot,
                title: words.words.overrideHint,
            }));
        }

        return El(DomTag.Div, {
            className: [classes.header, classes.value].join(words.classJoin),
            title: words.words.headerHint,
        }, parts);
    }

    FoldButton(field, open, write, grouped)
    {
        return El(DomTag.Button, {
            className: classes.fold,
            text: open ? words.words.open : words.words.closed,
            title: words.words.foldHint,
            attributes: { type: words.buttonType },
            on: {
                click: () =>
                {
                    if (open)
                    {
                        unfolded.delete(field.path);
                    }
                    else
                    {
                        unfolded.add(field.path);
                    }
                    write(grouped);
                },
            },
        });
    }

    Children(field, grouped, keys, write)
    {
        const { value } = HeaderOf(grouped, keys);
        const inherited = grouped[keys.allKey];
        const rows = field.sides.map((side) =>
        {
            const label = FillTemplate(words.words.childLabel, {
                label: field.label,
                side: field.sideNames?.[side] ?? words.sideNames[side],
            });
            const input = this.NumberInput(
                grouped[side],
                inherited ?? value,
                (next) => write(SetOneSide(grouped, side, next)),
            );
            input.title = words.words.sideHint;

            return El(DomTag.Label, { className: classes.child }, [
                El(DomTag.Span, {
                    className: classes.childLabel,
                    text: label,
                }),
                input,
            ]);
        });

        return El(DomTag.Div, { className: classes.children }, rows);
    }

    NumberInput(value, placeholder, onSet)
    {
        const input = El(DomTag.Input, {
            className: this.classes.control,
            attributes: {
                type: words.numberType,
                placeholder: String(placeholder ?? words.blank),
                min: words.input.min,
                step: words.input.step,
            },
        });
        input.value = value ?? words.blank;
        input.addEventListener(DomEvent.Change, () => onSet(numberOrBlank(input.value)));

        return input;
    }

    UnitSelect(units, grouped, write)
    {
        const select = El(
            DomTag.Select,
            {
                className: this.classes.control,
                on: {
                    change: () => write({
                        ...grouped,
                        [defaults.unitKey]: select.value,
                    }),
                },
            },
            units.map((unit) => Option(unit, unit)),
        );
        select.value = grouped[defaults.unitKey] ?? units[0];

        return select;
    }
}
