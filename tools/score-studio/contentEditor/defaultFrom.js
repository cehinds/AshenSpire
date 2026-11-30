// A field whose key is missing shows the value another file holds there (`defaultFrom`), the way
// a bundle setting left out plays its module default. The copy is written only once it is edited.
import { CloneJson, GetFieldValue } from './fieldPaths.js';

/** The field's own value, else a copy of `defaultFrom.path` in the open `defaultFrom.file`. */
export function ValueOrDefault(field, value, store)
{
    const source = field.defaultFrom;
    if (value !== undefined || !source)
    {
        return value;
    }
    const root = store.Root(source.file);
    return CloneJson(GetFieldValue(root, source.path));
}
