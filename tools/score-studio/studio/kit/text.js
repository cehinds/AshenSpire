// Shared text toolkit over StudioText: TextGroup(prefix), Notify, and CountText.
// Group lookups check StudioText entries before metadata so keys like apply or name never clash.
import {
    StudioText,
    StudioTextAreas,
} from '../../studioText.js';
import { Toast } from '../toast.js';
import textConfig from './text.json' with { type: 'json' };

const {
    keySeparator,
    noteField,
    thenField,
    keyField,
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
    if (typeof dotPath !== stringType || !dotPath)
    {
        return {
            found: false,
            value: undefined,
        };
    }
    let current = root;
    for (const part of dotPath.split(keySeparator))
    {
        if (
            part === noteField
            || !current
            || typeof current !== objectType
            || !Object.hasOwn(current, part)
        )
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
    entry[keyField] = fullKey;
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
    if (!Object.hasOwn(groupNode, name) || name === noteField)
    {
        throw new Error(errors.unknownEntry + fullKey);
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
    throw new Error(errors.unknownEntry + fullKey);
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
            throw new Error(errors.unknownEntry + fullKey);
        }
        return StudioText(fullKey, tokens);
    };
    lookup[keyField] = prefix;
    lookup[GROUP_KEY] = prefix;
    return new Proxy(lookup, {
        get(target, property)
        {
            if (typeof property !== stringType)
            {
                return target[property];
            }
            if (Object.hasOwn(groupNode, property) && property !== noteField)
            {
                return resolveMember(
                    prefix,
                    groupNode,
                    cache,
                    property,
                );
            }
            if (property === keyField)
            {
                return target[property];
            }
            if (property === thenField)
            {
                return undefined;
            }
            throw new Error(`${errors.unknownEntry}${prefix}${keySeparator}${property}`);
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
        throw new Error(`${errors.unknownEntry}${prefix}${keySeparator}${plural}`);
    }
    return `${prefix}${keySeparator}${plural}`;
}

function formEntryFromMap(byForm, count)
{
    if (!byForm || typeof byForm !== objectType)
    {
        return undefined;
    }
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
    if (typeof picked !== functionType && typeof picked !== stringType)
    {
        throw new Error(errors.unknownEntry + String(count));
    }
    const merged = {
        count,
        ...tokens,
    };
    return typeof picked === functionType
        ? picked(merged)
        : StudioText(picked, merged);
}
