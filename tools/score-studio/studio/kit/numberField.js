// Parses, rounds and clamps typed number inputs from JSON rules (such as studioSettings.overrides).

/** Parses a raw input under { round, min, max }; returns null for blank or non-finite values. */
export function ParseNumberField(raw, rule = {})
{
    if (
        raw === null
        || raw === undefined
        || raw === true
        || raw === false
    )
    {
        return null;
    }
    if (String(raw).trim() === '')
    {
        return null;
    }
    let value = Number(raw);
    if (!Number.isFinite(value))
    {
        return null;
    }
    if (rule?.round === true)
    {
        value = Math.round(value);
    }
    if (Number.isFinite(rule?.min))
    {
        value = Math.max(rule.min, value);
    }
    if (Number.isFinite(rule?.max))
    {
        value = Math.min(rule.max, value);
    }
    return value === 0
        ? 0
        : value;
}

/** Parses each field in valuesByField using rulesByField[field], omitting blank/invalid entries. */
export function ReadNumberFields(valuesByField, rulesByField)
{
    const result = {};
    if (!valuesByField)
    {
        return result;
    }
    for (const [field, raw] of Object.entries(valuesByField))
    {
        const rule = rulesByField && Object.hasOwn(rulesByField, field)
            ? rulesByField[field]
            : undefined;
        const parsed = ParseNumberField(raw, rule);
        if (parsed !== null)
        {
            result[field] = parsed;
        }
    }
    return result;
}
