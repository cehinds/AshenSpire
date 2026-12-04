// A console argument as text, with a depth, item and length cap, so logging a huge object into the
// Output pane stays cheap: the walk stops once the character budget is spent.
import hosted from '../config/hosted.json' with { type: 'json' };

const limits = hosted.output.describe;
const NO_LEFT = 0;
const FIRST = 0;
const ONE = 1;

function spend(state, text)
{
    state.left -= text.length;
    return text;
}

function isDone(state)
{
    return state.left <= NO_LEFT;
}

function plain(value)
{
    if (typeof value === 'string')
    {
        return JSON.stringify(value);
    }
    if (typeof value === 'function')
    {
        return `${limits.functionMark} ${value.name}`.trim();
    }
    return String(value);
}

function entryText(state, key, value, depth)
{
    const child = walk(state, value, depth + 1);
    return key === null
        ? child
        : `${JSON.stringify(key)}${limits.pairJoin}${child}`;
}

// At most one pair more than the cap is read, so a huge list or object costs the cap, not its size.
function firstPairs(value, isList)
{
    const pairs = [];
    const wanted = limits.maxItems + ONE;
    if (isList)
    {
        for (let index = FIRST; index < Math.min(value.length, wanted); index++)
        {
            pairs.push([null, value[index]]);
        }
        return pairs;
    }
    for (const key in value)
    {
        if (pairs.length >= wanted)
        {
            break;
        }
        if (Object.hasOwn(value, key))
        {
            pairs.push([key, value[key]]);
        }
    }
    return pairs;
}

function listText(state, pairs, depth, [open, close])
{
    const shown = [];
    for (const [key, value] of pairs.slice(FIRST, limits.maxItems))
    {
        if (isDone(state))
        {
            break;
        }
        shown.push(spend(state, entryText(state, key, value, depth)));
    }
    if (pairs.length > shown.length)
    {
        shown.push(limits.ellipsis);
    }
    return `${open}${shown.join(limits.itemJoin)}${close}`;
}

function walk(state, value, depth)
{
    if (value instanceof Error)
    {
        return spend(state, `${value.name}: ${value.message}`);
    }
    if (value === null || typeof value !== 'object')
    {
        return spend(state, plain(value));
    }
    if (state.seen.has(value))
    {
        return spend(state, limits.circularMark);
    }
    if (depth >= limits.maxDepth)
    {
        return spend(state, limits.depthMark);
    }
    state.seen.add(value);
    const isList = Array.isArray(value);
    const pairs = firstPairs(value, isList);
    const brackets = isList
        ? limits.listBrackets
        : limits.objectBrackets;
    const text = listText(state, pairs, depth, brackets);
    state.seen.delete(value);
    return text;
}

/** The value as text, cut at the configured size; a string is returned as it is. */
export function DescribeValue(value)
{
    if (typeof value === 'string')
    {
        return value;
    }
    const state = {
        left: limits.maxChars,
        seen: new Set(),
    };
    try
    {
        const text = walk(state, value, FIRST);
        return text.length > limits.maxChars
            ? `${text.slice(FIRST, limits.maxChars)}${limits.ellipsis}`
            : text;
    }
    catch
    {
        return String(value);
    }
}
