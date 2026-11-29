// `choiceLines`: one dense select line per item of an object field. Each item names its own
// label, hint and stored choice; the choices and their words come from the entry, never code.
import { GetFieldValue } from '../fieldPaths.js';
import { FeatureLinesRenderer } from '../mechanics/featureLineRenderers.js';

const SELECT_TYPE = 'select';
const PATH_SEPARATOR = '.';
// Keys such as $note describe a file; they are never lines.
const METADATA_PREFIX = '$';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The lines of a `choiceLines` field: one per item key, read from the entry being edited. */
export function ChoiceLines(entryValue, field)
{
    const items = GetFieldValue(entryValue || {}, field.path);
    if (!isPlainObject(items))
    {
        return [];
    }
    const words = GetFieldValue(entryValue, field.optionWords);
    return Object.keys(items)
        .filter((key) => !key.startsWith(METADATA_PREFIX))
        .map((key) =>
        {
            const item = isPlainObject(items[key])
                ? items[key]
                : {};
            return {
                type: SELECT_TYPE,
                relativePath: `${key}${PATH_SEPARATOR}${field.valueKey}`,
                label: item[field.labelKey] || key,
                hint: item[field.hintKey] || '',
                value: item[field.valueKey],
                from: field.from,
                optionWords: isPlainObject(words)
                    ? words
                    : {},
            };
        });
}

export class ChoiceLinesRenderer extends FeatureLinesRenderer
{
    Lines(field, entryValue)
    {
        return ChoiceLines(entryValue, field);
    }

    LineField(spec)
    {
        return {
            ...super.LineField(spec),
            from: spec.from,
            optionWords: spec.optionWords,
        };
    }
}
