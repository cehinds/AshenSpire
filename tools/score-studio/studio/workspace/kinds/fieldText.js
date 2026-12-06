// What a field of a record reads as, in words. Pure (it reads no Studio state), so the gallery's
// row adapter can use it with fixtures.
import config from './kinds.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const EMPTY_VALUE = '';

/** The types a kind file gives its fields. */
export const FieldTypes = Object.freeze(
    Object.fromEntries(config.fieldTypes.map(type => [type, type])),
);

/**
 * What a field of a record reads as: a flag its yes or no word, a choice its choice's word, a
 * pointer the name nameOf(kind, id) gives, and an empty value its field's empty word if it has one.
 */
export function FieldText(field, record, nameOf)
{
    const value = record[field.id];
    if (field.type === FieldTypes.flag)
    {
        return StudioText(value
            ? field.yesKey
            : field.noKey);
    }
    if (field.type === FieldTypes.choice)
    {
        const chosen = field.choices.find(choice => choice.value === value);
        return chosen
            ? StudioText(chosen.labelKey)
            : String(value ?? EMPTY_VALUE);
    }
    if (field.type === FieldTypes.ref && value)
    {
        return nameOf(field.kind, value);
    }
    const text = String(value ?? EMPTY_VALUE);
    return text || !field.emptyKey
        ? text
        : StudioText(field.emptyKey);
}
