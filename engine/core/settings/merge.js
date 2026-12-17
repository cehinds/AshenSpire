// The one settings merge: Studio appsettings and game switches lay an override over a base with it.

function isPlainObject(value)
{
    return value !== null
        && value !== undefined
        && Object.getPrototypeOf(value) === Object.prototype;
}

/**
 * Lays an override over a base: objects merge key by key, anything else (arrays too) replaces.
 * @param {*} base The base value.
 * @param {*} override The value laid over it.
 * @returns {*} The merged value; neither input is changed.
 */
export function MergeSettings(base, override)
{
    if (!isPlainObject(base) || !isPlainObject(override))
    {
        return override ?? base;
    }

    const merged = { ...base };

    Object.entries(override).forEach(([key, value]) =>
    {
        merged[key] = MergeSettings(
            base[key],
            value,
        );
    });

    return merged;
}
