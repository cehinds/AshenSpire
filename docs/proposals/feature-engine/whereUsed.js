// Studio's "where used": content that names a feature, plus features that require it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FillText } from './textFill.js';

const TEXT_ENCODING = 'utf8';

function isObject(value)
{
    return Boolean(value) && typeof value === 'object';
}

/** The keys (or the key holding the value) under which `id` appears anywhere inside `value`. */
function findMentions(value, id, key = null)
{
    if (value === id)
    {
        return [key];
    }
    if (!isObject(value))
    {
        return [];
    }
    return Object.entries(value).flatMap(([childKey, child]) =>
    {
        const ownKey = childKey === id
            ? [childKey]
            : [];
        const childKeyName = Array.isArray(value)
            ? key
            : childKey;
        return [
            ...ownKey,
            ...findMentions(child, id, childKeyName),
        ];
    });
}

function sourceUses(source, id, root, text)
{
    const entries = JSON.parse(readFileSync(join(root, source.file), TEXT_ENCODING));
    return entries.flatMap((entry) =>
    {
        const keys = [...new Set(findMentions(entry, id))];
        return keys.map((key) => ({
            kind: source.label,
            name: entry[source.nameField],
            detail: FillText(text.usedInKey, { key }),
        }));
    });
}

/** Everything that would be affected by changing or removing feature `id`. */
export function WhereUsed(registry, id, root, text)
{
    const content = registry.parent.usageSources
        .flatMap((source) => sourceUses(source, id, root, text));
    return {
        content,
        features: registry.UsersOf(id),
    };
}
