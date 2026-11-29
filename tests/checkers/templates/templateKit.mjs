// tests/checkers/templates/templateKit.mjs — what every checker template shares.
// It fills `{word}` patterns, calls probes, reads lists and checks criteria.

const WORD_PATTERN = /\{(\w+)\}/g;
const WHOLE_WORD_PATTERN = /^\{(\w+)\}$/;
const NO_ARGS = Object.freeze({});

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function fillText(text, words)
{
    const whole = WHOLE_WORD_PATTERN.exec(text);
    if (whole && whole[1] in words)
    {
        return words[whole[1]];
    }
    return text.replace(WORD_PATTERN, (match, word) => (word in words
        ? String(words[word])
        : match));
}

/** A `{word}` pattern with each known word filled in; unknown words stay as written. */
export function FillPattern(pattern, words)
{
    return String(fillText(pattern, words));
}

// Text that is exactly one `{word}` takes the word's own value, so a number seed stays a number.
export function FillArgs(value, words)
{
    if (typeof value === 'string')
    {
        return fillText(value, words);
    }
    if (Array.isArray(value))
    {
        return value.map(entry => FillArgs(entry, words));
    }
    if (!isPlainObject(value))
    {
        return value;
    }
    return Object.fromEntries(
        Object.entries(value)
            .map(([key, entry]) => [key, FillArgs(entry, words)]),
    );
}

export function IsProbeCall(value)
{
    return isPlainObject(value) && typeof value.probe === 'string';
}

export function CallProbe(
    call,
    probes,
    words = NO_ARGS,
)
{
    if (!IsProbeCall(call))
    {
        throw new Error(`a probe call must be { probe, args }, got ${JSON.stringify(call)}`);
    }
    return probes.Call(call.probe, FillArgs(call.args ?? NO_ARGS, words));
}

/** A list given as literal JSON, or the list a probe call returns. */
export function ResolveList(
    value,
    probes,
    label,
    words = NO_ARGS,
)
{
    const list = IsProbeCall(value)
        ? CallProbe(
            value,
            probes,
            words,
        )
        : value;
    if (!Array.isArray(list))
    {
        throw new Error(`criteria.${label} must be a list or a probe call that returns one`);
    }
    return list;
}

export function RequireText(value, label)
{
    if (typeof value !== 'string' || value.trim() === '')
    {
        throw new Error(`criteria.${label} must be text`);
    }
    return value;
}

export function RequireList(value, label)
{
    if (!Array.isArray(value) || !value.length)
    {
        throw new Error(`criteria.${label} must be a non-empty list`);
    }
    return value;
}

export function Result(
    name,
    ok,
    detail,
)
{
    return {
        name,
        ok,
        detail,
    };
}
