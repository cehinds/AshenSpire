// A dropdown whose options are fixed (`options`) or named in config (`from`, see optionSource.js).
// A `from` select flags a stored value that is not in its list, so a stale id shows red.
import { El, Option } from '../dom.js';
import { FormatFieldInput, GetFieldValue } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';
import { DomTag } from '../../studio/kit/dom.js';
import words from './sourceSelect.json' with { type: 'json' };

const EMPTY_VALUE = '';
const STRING_TYPE = words.textType;

function mayBeBlank(field)
{
    return Boolean(field.omitEmpty || field.allowEmpty);
}

export class SelectRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const listed = this.Listed(field, context);
        const current = this.ListedForm(field, listed, FormatFieldInput(value));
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
            DomTag.Select,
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

    // A field's `acceptForms` are prefixes a stored id may carry or lack; the listed form is shown,
    // and the file keeps its own form until the field is changed.
    ListedForm(field, listed, stored)
    {
        if (listed.includes(stored))
        {
            return stored;
        }
        const forms = field.acceptForms || [];
        const alternatives = forms.flatMap((prefix) => [
            `${prefix}${stored}`,
            stored.startsWith(prefix)
                ? stored.slice(prefix.length)
                : stored,
        ]);
        return alternatives.find((form) => listed.includes(form)) ?? stored;
    }

    // `optionLabels` is a dot path in the edited entry to a { value: shown name } map; a source
    // with `labelField` also shows each item's own name for its id, an entry label winning.
    OptionLabels(field, context)
    {
        const entryLabels = field.optionLabels
            ? GetFieldValue(context.entryValue(), field.optionLabels) || {}
            : {};
        return {
            ...this.SourceLabels(field, context),
            ...entryLabels,
        };
    }

    SourceLabels(field, context)
    {
        const labelField = field.from?.labelField;
        if (!labelField || !context.items)
        {
            return {};
        }
        const named = context.items(field.from)
            .filter(({ item }) => typeof item?.[labelField] === STRING_TYPE)
            .map(({ value, item }) => [
                value,
                item[labelField],
            ]);
        return Object.fromEntries(named);
    }

    // An entry label wins, then the `optionWords` word; a value with neither shows as is.
    ChoiceText(field, choice, labels)
    {
        const word = labels[choice] ?? field.optionWords?.[choice];
        return typeof word === STRING_TYPE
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
            : field.emptyText ?? KitText(context.kit, words.textKeys.emptyChoice);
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
        const blankOut = field.emptyValue !== undefined
            ? field.emptyValue
            : undefined;
        context.onChange(omit
            ? blankOut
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
                words.textKeys.notInList,
                { value: current },
            );
        context.problems.ReportStored(context.path, message);
    }
}
