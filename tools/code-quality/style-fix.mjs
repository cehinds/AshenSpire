// Applies the style rules a line break can fix (lists, nested objects, ternaries), then formats.
import { FormatSource } from './format.mjs';
import { StyleBreakPositions } from './style.mjs';

const MAX_FIX_PASSES = 6;
const LINE_BREAK = '\n';

function insertBreaks(text, positions)
{
    let result = text;
    for (const position of positions)
    {
        result = result.slice(0, position) + LINE_BREAK + result.slice(position);
    }
    return result;
}

export function FixStyle(path, text)
{
    let current = FormatSource(path, text);
    for (let pass = 0; pass < MAX_FIX_PASSES; pass++)
    {
        const positions = StyleBreakPositions(path, current);
        if (!positions.length)
        {
            return current;
        }
        current = FormatSource(path, insertBreaks(current, positions));
    }
    return current;
}
