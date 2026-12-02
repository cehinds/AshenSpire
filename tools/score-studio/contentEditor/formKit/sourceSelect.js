// A dropdown whose options are fixed (`options`) or named in config (`from`, see optionSource.js).
// A `from` select flags a stored value that is not in its list, so a stale id shows red.
import { El, Option } from '../dom.js';
import { FormatFieldInput, GetFieldValue } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';

const EMPTY_VALUE = '';

function mayBeBlank(field)
{
    return Boolean(field.omitEmpty || field.allowEmpty);
}

export class SelectRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const current = FormatFieldInput(value);
        const listed = this.Listed(field, context);
        const known = listed.includes(current) || current === EMPTY_VALUE;
        const choices = known
            ? listed
            : [
                current,
                ...listed,
            ];
        const labels = this.OptionLabels(field, context);
        const optionElements = [
            this.EmptyChoice(field, context),
            ...choices.map((choice) => Option(this.ChoiceText(field, choice, labels), choice)),
        ];
        const select = El(
            'select',
            {
                className: this.classes.control,
                on: {
                    change: () => this.Accept({
                        field,
                        chosen: select.value,
                        listed,
                        context,
                    }),
                },
            },
            optionElements,
        );
        select.value = current;
        this.ReportUnlisted({
            field,
            current,
            known,
            context,
        });
        return select;
    }

    // `optionLabels` is a dot path in the edited entry to a { value: shown name } map.
    OptionLabels(field, context)
    {
        if (field.from && field.sourceLabel)
        {
            return Object.fromEntries(context.items(field.from).map(({ value, item }) =>
                [value, item?.[field.sourceLabel] || value]));
        }
        if (!field.optionLabels)
        {
            return {};
        }
        const entryValue = context.entryValue();
        return GetFieldValue(entryValue, field.optionLabels) || {};
    }

    // An entry label wins, then the `optionWords` word; a value with neither shows as is.
    ChoiceText(field, choice, labels)
    {
        const word = labels[choice] ?? field.optionWords?.[choice];
        return typeof word === 'string'
            ? word
            : choice;
    }

    Listed(field, context)
    {
        return field.from
            ? context.options(field.from)
            : field.options;
    }

    // Only a select that may be blank gets a blank choice, named by `emptyText` when it has one;
    // a compact one shows its label.
    EmptyChoice(field, context)
    {
        if (!mayBeBlank(field))
        {
            return null;
        }
        const text = field.compact
            ? field.label
            : field.emptyText ?? KitText(context.kit, 'emptyChoice');
        return Option(text, EMPTY_VALUE);
    }

    Accept({ field, chosen, listed, context })
    {
        const isBlank = chosen === EMPTY_VALUE;
        this.ReportUnlisted({
            field,
            current: chosen,
            known: isBlank || listed.includes(chosen),
            context,
        });
        const omit = isBlank && mayBeBlank(field);
        context.onChange(omit
            ? undefined
            : chosen);
    }

    ReportUnlisted({ field, current, known, context })
    {
        if (!field.from)
        {
            return;
        }
        const message = known
            ? null
            : KitText(
                context.kit,
                'notInList',
                { value: current },
            );
        context.problems.ReportStored(context.path, message);
    }
}
