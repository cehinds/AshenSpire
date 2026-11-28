// Studio's "where used": content that names a feature, plus features that require it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FillText } from './textFill.js';

const TEXT_ENCODING = 'utf8';
const NO_KEY = null;

function isObject(value)
{
    return Boolean(value) && typeof value === 'object';
}

function childMentions(
    value,
    id,
    key,
)
{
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
            ...findMentions(
                child,
                id,
                childKeyName,
            ),
        ];
    });
}

function findMentions(
    value,
    id,
    key = NO_KEY,
)
{
    if (value === id)
    {
        return [key];
    }
    if (!isObject(value))
    {
        return [];
    }
    return childMentions(
        value,
        id,
        key,
    );
}

function entryUses(entry, context)
{
    const keys = [...new Set(findMentions(entry, context.id))];
    return keys.map((key) =>
    {
        const words = {
            key,
        };
        return {
            kind: context.source.label,
            name: entry[context.source.nameField],
            detail: FillText(context.text.usedInKey, words),
        };
    });
}

function sourceUses(source, context)
{
    const path = join(context.root, source.file);
    const entries = JSON.parse(readFileSync(path, TEXT_ENCODING));
    const sourceContext = {
        ...context,
        source,
    };
    return entries.flatMap((entry) => entryUses(entry, sourceContext));
}

export function WhereUsed(
    registry,
    id,
    root,
)
{
    const context = {
        id,
        root,
        text: registry.text,
    };
    const content = registry.parent.usageSources.flatMap((source) =>
    {
        return sourceUses(source, context);
    });
    return {
        content,
        features: registry.UsersOf(id),
    };
}
