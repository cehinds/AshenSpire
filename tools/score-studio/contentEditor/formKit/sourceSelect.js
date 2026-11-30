// A dropdown whose options are fixed (`options`) or named in config (`from`, see optionSource.js).
// A `from` select flags a stored value that is not in its list, so a stale id shows red.
import { El, Option } from '../dom.js';
import { FormatFieldInput } from '../fieldPaths.js';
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
        const optionElements = [
            this.EmptyChoice(field, context),
            ...choices.map((choice) => Option(this.ChoiceText(field, choice), choice)),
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

    // `optionWords` maps a stored value to the word shown for it; a value it lacks shows as is.
    ChoiceText(field, choice)
    {
        const word = field.optionWords?.[choice];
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
