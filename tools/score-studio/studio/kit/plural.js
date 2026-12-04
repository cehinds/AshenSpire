// One place that picks the singular or plural form of a count label ("1 item", "2 items").
// A label's text is an object with a `one` and an `other` form; callers pass it, or its key.
import pluralConfig from './plural.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const { forms } = pluralConfig;

/** The form name for a count: `one` for exactly one, else `other`. */
export function PluralForm(count)
{
    return count === pluralConfig.singularCount
        ? forms.one
        : forms.other;
}

/** The part of a forms object (words or keys by form) that fits the count. */
export function PluralPick(byForm, count)
{
    return byForm[PluralForm(count)];
}

/** The text key for the count: `<key>.one` or `<key>.other`. */
export function PluralKey(key, count)
{
    return [
        key,
        PluralForm(count),
    ].join(pluralConfig.keySeparator);
}

/** The studio text at `<key>.one` or `<key>.other`, with {count} filled in. */
export function PluralStudioText(key, count, tokens = {})
{
    return StudioText(
        PluralKey(key, count),
        {
            ...tokens,
            count,
        },
    );
}
