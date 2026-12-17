// The quick-add chips: the features used most recently, filled from the default list.
// Pure helpers; cardFeatureEdits draws the chips and records each add.

/** The recent list with `value` moved to the front, kept to `limit` entries. */
export function NextRecentFeatures(
    recent,
    value,
    limit,
)
{
    return [
        value,
        ...recent.filter(entry => entry !== value),
    ].slice(0, limit);
}

/** The chip values to show: recent ones first, then defaults not already shown, `count` in all. */
export function ChipValues(
    recent,
    defaults,
    count,
)
{
    const shown = [];
    for (const value of [...recent, ...defaults])
    {
        if (!shown.includes(value))
        {
            shown.push(value);
        }
    }
    return shown.slice(0, count);
}
