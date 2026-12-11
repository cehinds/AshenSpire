// A project's drafted JSON file or key meets a game that has moved on since the draft's base:
// the draft's own changes are kept and everything the game gained meanwhile comes through.
import config from './keyedPath.json' with { type: 'json' };

const MISSING = Symbol();
const CRLF = /\r\n/g;

function isObject(value)
{
    return value !== null && typeof value === typeof {} && !Array.isArray(value);
}

function sameValue(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

function keysOf(...objects)
{
    return [...new Set(objects.flatMap(item => Object.keys(item ?? {})))];
}

function mergeKey(base, draft, current)
{
    if (sameValue(draft, base))
    {
        return current;
    }
    if (isObject(draft) && isObject(current) && (isObject(base) || base === MISSING))
    {
        return ThreeWayMerge(isObject(base) ? base : {}, draft, current);
    }
    return draft;
}

/**
 * The current value with the draft's changes since the base laid over it.
 * A key the draft left as the base had it takes the current value; a key the draft changed
 * keeps the draft's; a key only the game has stays; a key the draft removed is removed.
 */
export function ThreeWayMerge(base, draft, current)
{
    if (!isObject(draft) || !isObject(current))
    {
        return draft;
    }
    const merged = {};
    for (const key of keysOf(base, draft, current))
    {
        const inDraft = Object.hasOwn(draft, key);
        const inBase = Object.hasOwn(base ?? {}, key);
        if (!inDraft && inBase)
        {
            continue;
        }
        merged[key] = mergeKey(
            inBase ? base[key] : MISSING,
            inDraft ? draft[key] : MISSING,
            Object.hasOwn(current, key) ? current[key] : MISSING,
        );
        if (merged[key] === MISSING)
        {
            delete merged[key];
        }
    }
    return merged;
}

/** A draft with no base: the keys the game has and the draft lacks are filled in. */
export function FillMissing(draft, current)
{
    if (!isObject(draft) || !isObject(current))
    {
        return draft;
    }
    return Object.fromEntries(keysOf(current, draft).map(key => [
        key,
        Object.hasOwn(draft, key)
            ? FillMissing(draft[key], current[key])
            : current[key],
    ]));
}

function parsedJson(text)
{
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

function sameText(left, right)
{
    const normalized = (text) => String(text).replace(CRLF, config.lineEnd);
    return normalized(left) === normalized(right);
}

/**
 * A draft's JSON text laid over the game's text as it is now, or the draft text unchanged when
 * either is not JSON or the draft is current. With the base the draft was taken from, a key the
 * draft deleted stays deleted; without one, every key the game has and the draft lacks is filled.
 */
export function MergedDraftText(
    text,
    base,
    current,
    indent,
)
{
    const upToDate = current === null
        || current === undefined
        || (base !== undefined && sameText(base, current));
    if (upToDate)
    {
        return text;
    }
    const draft = parsedJson(text);
    const own = parsedJson(current);
    if (draft === undefined || own === undefined)
    {
        return text;
    }
    const baseValue = base === undefined
        ? undefined
        : parsedJson(base);
    const merged = baseValue === undefined
        ? FillMissing(draft, own)
        : ThreeWayMerge(baseValue, draft, own);
    return JSON.stringify(
        merged,
        null,
        indent,
    );
}
