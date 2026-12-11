// `multiSelect`: the chosen ids of a source as chips with a remove mark, and a "+ Add" dropdown
// of the rest. It stores an array of ids in the source's order. The field names its `from`
// source, a `labelKey` and a `hintKey` for each item's words.
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomTag } from '../../studio/kit/dom.js';
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import words from './multiSelect.json' with { type: 'json' };

const { classes } = words;

// The chosen ids, in the order the source lists them; an id the source dropped stays at the end.
export function InSourceOrder(chosen, ids)
{
    const wanted = new Set(chosen);

    return [
        ...ids.filter((id) => wanted.has(id)),
        ...chosen.filter((id) => !ids.includes(id)),
    ];
}

export class MultiSelectRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const items = context.items(field.from);
        const ids = items.map((entry) => entry.value);
        const chosen = Array.isArray(value)
            ? value
            : [];
        const wordsOf = (id) => this.WordsOf(items, id, field);
        const write = (next) =>
        {
            context.onChange(InSourceOrder(next, ids));
            context.refresh();
        };
        const chips = chosen.map((id) => this.Chip(wordsOf(id), () =>
        {
            write(chosen.filter((other) => other !== id));
        }));
        const rest = ids.filter((id) => !chosen.includes(id));

        return El(DomTag.Div, { className: classes.wrap }, [
            ...chips,
            this.AddSelect(rest, wordsOf, (id) => write([...chosen, id])),
        ]);
    }

    WordsOf(items, id, field)
    {
        const item = items.find((entry) => entry.value === id)?.item ?? {};

        return {
            id,
            label: item[field.labelKey] || id,
            hint: item[field.hintKey] || words.blank,
        };
    }

    Chip({ id, label, hint }, onRemove)
    {
        const remove = El(DomTag.Button, {
            className: classes.remove,
            text: words.words.removeMark,
            title: FillTemplate(words.words.removeHint, { label }),
            attributes: { type: words.buttonType },
            on: { click: onRemove },
        });

        return El(DomTag.Span, {
            className: classes.chip,
            text: label,
            title: hint,
            attributes: { [words.idAttribute]: id },
        }, [remove]);
    }

    AddSelect(rest, wordsOf, onAdd)
    {
        if (rest.length === 0)
        {
            return El(DomTag.Span, {});
        }
        const select = El(
            DomTag.Select,
            {
                className: [this.classes.control, classes.add].join(words.classJoin),
                title: words.words.addHint,
                on: {
                    change: () => onAdd(select.value),
                },
            },
            [
                Option(words.words.addPrompt, words.blank),
                ...rest.map((id) => Option(wordsOf(id).label, id)),
            ],
        );
        select.value = words.blank;

        return select;
    }
}
