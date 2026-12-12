// The form fields of an entry whose settings are not listed in config: one per key of the
// resolved entry (its own and what it inherits), typed by the stored value. No DOM.
import defaults from './inferFields.json' with { type: 'json' };
import { WordsOf } from './fileSections.js';

const ARRAY_KIND = defaults.arrayKind;
const NULL_KIND = defaults.nullKind;
const FIRST = 0;

function kindOf(value)
{
    if (Array.isArray(value))
    {
        return ARRAY_KIND;
    }
    return value === null
        ? NULL_KIND
        : typeof value;
}

function fieldFor(key, value, settings)
{
    const kinds = settings.kinds;
    const kind = kinds[kindOf(value)]
        ? kindOf(value)
        : settings.fallbackKind;
    const field = {
        path: key,
        label: WordsOf(key),
        ...kinds[kind],
    };
    if (kind === ARRAY_KIND)
    {
        field.itemType = settings.itemTypes[typeof value[FIRST]] ?? settings.itemDefault;
    }
    return field;
}

/**
 * The fields for a resolved entry, in its key order. `overrides` is the section's own
 * inferFields object; its keys replace the defaults in inferFields.json.
 */
export function InferredFields(resolved, overrides = {})
{
    const settings = {
        ...defaults,
        ...overrides,
    };
    return Object.entries(resolved ?? {})
        .filter(([key]) => !key.startsWith(settings.skipPrefix))
        .filter(([key]) => !settings.skipKeys.includes(key))
        .map(([key, value]) => fieldFor(key, value, settings));
}
