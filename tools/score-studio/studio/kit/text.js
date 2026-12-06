// One shared text toolkit over StudioText: TextGroup(prefix) replaces per-module key tables,
// Notify(keyOrEntry, tokens, options) toasts a StudioText line, and CountText picks none/one/many.
import {
    StudioText,
    StudioTextAreas,
} from '../../studioText.js';
import { Toast } from '../toast.js';
import textConfig from './text.json' with { type: 'json' };

const {
    keySeparator,
    noteKey,
    thenKey,
    stringType,
    objectType,
    functionType,
    forms,
    counts,
    errors,
} = textConfig;
const GROUP_KEY = Symbol();

function lookUpPath(root, dotPath)
{
    let current = root;
    for (const part of dotPath.split(keySeparator))
    {
        if (!current || typeof current !== objectType || !Object.hasOwn(current, part))
        {
            return {
                found: false,
                value: undefined,
            };
        }
        current = current[part];
    }
    return {
        found: true,
        value: current,
    };
}

function groupNodeAt(prefix)
{
    const { found, value } = lookUpPath(StudioTextAreas(), prefix);
    if (!found || !value || typeof value !== objectType)
    {
        throw new Error(errors.unknownGroup + prefix);
    }
    return value;
}

function makeEntry(fullKey)
{
    const entry = (tokens = {}) => StudioText(fullKey, tokens);
    entry.key = fullKey;
    return entry;
}

function resolveMember(
    prefix,
    groupNode,
    cache,
    name,
)
{
    if (name in cache)
    {
        return cache[name];
    }
    const fullKey = `${prefix}${keySeparator}${name}`;
    if (!Object.hasOwn(groupNode, name) || name === noteKey)
    {
        throw new Error(errors.unknownKey + fullKey);
    }
    const raw = groupNode[name];
    if (typeof raw === stringType)
    {
        cache[name] = makeEntry(fullKey);
        return cache[name];
    }
    if (raw && typeof raw === objectType)
    {
        cache[name] = TextGroup(fullKey);
        return cache[name];
    }
    throw new Error(errors.unknownKey + fullKey);
}

/**
 * A checked accessor for the StudioText group at `prefix`. Read `group.name(tokens)` with no key
 * literals, call `group(dynamicName, tokens)` for a name held in data, or descend into subgroups.
 */
export function TextGroup(prefix)
{
    const groupNode = groupNodeAt(prefix);
    const cache = Object.create(null);
    const lookup = (subkey, tokens = {}) =>
    {
        const fullKey = `${prefix}${keySeparator}${subkey}`;
        const { found, value } = lookUpPath(groupNode, subkey);
        if (!found || typeof value !== stringType)
        {
            throw new Error(errors.unknownKey + fullKey);
        }
        return StudioText(fullKey, tokens);
    };
    lookup.key = prefix;
    lookup[GROUP_KEY] = prefix;
    return new Proxy(lookup, {
        get(target, property)
        {
            if (typeof property !== stringType || property in target)
            {
                return target[property];
            }
            if (property === thenKey && !Object.hasOwn(groupNode, thenKey))
            {
                return undefined;
            }
            return resolveMember(
                prefix,
                groupNode,
                cache,
                property,
            );
        },
    });
}

/** Renders a StudioText key or TextGroup entry with `tokens` and shows it as a Toast. */
export function Notify(
    keyOrEntry,
    tokens = {},
    options = {},
)
{
    const message = typeof keyOrEntry === functionType
        ? keyOrEntry(tokens)
        : StudioText(keyOrEntry, tokens);
    return Toast(message, options);
}

function formEntryFromGroup(prefix, count)
{
    const node = groupNodeAt(prefix);
    if (count === counts.zero && typeof node[forms.none] === stringType)
    {
        return `${prefix}${keySeparator}${forms.none}`;
    }
    if (count === counts.singular && typeof node[forms.one] === stringType)
    {
        return `${prefix}${keySeparator}${forms.one}`;
    }
    const plural = typeof node[forms.many] === stringType
        ? forms.many
        : forms.other;
    if (typeof node[plural] !== stringType)
    {
        throw new Error(`${errors.unknownKey}${prefix}${keySeparator}${plural}`);
    }
    return `${prefix}${keySeparator}${plural}`;
}

function formEntryFromMap(byForm, count)
{
    if (count === counts.zero && byForm[forms.none])
    {
        return byForm[forms.none];
    }
    if (count === counts.singular && byForm[forms.one])
    {
        return byForm[forms.one];
    }
    return byForm[forms.many] ?? byForm[forms.other];
}

/**
 * Picks the `none` (when present for 0), `one` (for 1), or `many`/`other` form from a StudioText
 * prefix, a TextGroup, or a `{ none?, one, many|other }` map, filling `{ count, ...tokens }`.
 */
export function CountText(
    source,
    count,
    tokens = {},
)
{
    const prefix = typeof source === stringType
        ? source
        : source?.[GROUP_KEY];
    const picked = prefix
        ? formEntryFromGroup(prefix, count)
        : formEntryFromMap(source, count);
    const merged = {
        count,
        ...tokens,
    };
    return typeof picked === functionType
        ? picked(merged)
        : StudioText(picked, merged);
}
