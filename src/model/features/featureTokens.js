// Fills {path} tokens inside JSON values: the feature catalog fills {values.x} in feature files and
// the feature runner fills {statusId} and step settings in method templates.
import { FillTemplate } from '../textTemplate.js';
import { LookUpPath } from '../valuePath.js';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// A string that is one whole token keeps the type of its value; other strings are filled as text.
function fillString(text, filler)
{
    const whole = filler.grammar.whole.exec(text);
    if (whole)
    {
        const { found, value } = LookUpPath(filler.scope, whole[1]);
        if (!found)
        {
            filler.onMissing(whole[1]);
        }
        return found
            ? value
            : text;
    }
    for (const [, token] of text.matchAll(filler.grammar.any))
    {
        if (!LookUpPath(filler.scope, token).found)
        {
            filler.onMissing(token);
        }
    }
    return FillTemplate(text, filler.scope);
}

function fillValue(value, filler)
{
    if (typeof value === 'string')
    {
        return fillString(value, filler);
    }
    if (Array.isArray(value))
    {
        return value.map(item => fillValue(item, filler));
    }
    if (!isPlainObject(value))
    {
        return value;
    }
    const entries = Object.entries(value);
    return Object.fromEntries(entries.map(([key, item]) =>
    {
        return [
            key,
            fillValue(item, filler),
        ];
    }));
}

// Fills every token of `grammar` ({ whole, any } patterns) in `value` from `scope`.
export function FillTokens(
    value,
    scope,
    grammar,
    onMissing = () =>
    {},
)
{
    return fillValue(value, {
        scope,
        grammar,
        onMissing,
    });
}
