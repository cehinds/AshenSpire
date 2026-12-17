// Turns an engine value (an intent or an event) into plain data that can cross postMessage:
// depth, list length and key count are capped, cycles and functions are marked.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const { limits } = protocol;
const FUNCTION_TYPE = 'function';
const OBJECT_TYPE = 'object';
const FIRST_DEPTH = 0;
const NO_ITEMS = 0;

function plainItems(value)
{
    if (value instanceof Map)
    {
        return Object.fromEntries(value);
    }
    if (value instanceof Set)
    {
        return [...value];
    }
    return value;
}

function listOf(items, walk)
{
    const kept = items
        .slice(NO_ITEMS, limits.maxItems)
        .map(walk);
    return items.length > limits.maxItems
        ? [...kept, limits.cutMark]
        : kept;
}

function recordOf(record, walk)
{
    const keys = Object.keys(record);
    const kept = Object.fromEntries(
        keys
            .slice(NO_ITEMS, limits.maxItems)
            .map((key) => [key, walk(record[key])]),
    );
    if (keys.length > limits.maxItems)
    {
        kept[limits.cutMark] = limits.cutMark;
    }
    return kept;
}

/** A plain copy of `value` the bridge can post. */
export function SafeData(value, depth = FIRST_DEPTH, path = [])
{
    if (typeof value === FUNCTION_TYPE)
    {
        return undefined;
    }
    if (value === null || typeof value !== OBJECT_TYPE)
    {
        return value;
    }
    if (path.includes(value))
    {
        return limits.circularMark;
    }
    if (depth >= limits.maxDepth)
    {
        return limits.cutMark;
    }
    const walk = (inner) => SafeData(inner, depth + 1, [...path, value]);
    const plain = plainItems(value);
    return Array.isArray(plain)
        ? listOf(plain, walk)
        : recordOf(plain, walk);
}
