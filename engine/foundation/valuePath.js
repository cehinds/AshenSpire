// Reads a value inside plain JSON data by a dot path such as "stats.levelProfile.max".
const PATH_SEPARATOR = '.';

function isContainer(value)
{
    return value !== null && typeof value === 'object';
}

/**
 * Looks a dot path up in plain data; an empty path is the data itself.
 * @param {object} data The data to read.
 * @param {string} path The dot path.
 * @returns {{found: boolean, value: *}} Whether the path exists, and its value.
 */
export function LookUpPath(data, path)
{
    const keys = path
        ? String(path).split(PATH_SEPARATOR)
        : [];
    let value = data;
    for (const key of keys)
    {
        if (!isContainer(value) || !(key in value))
        {
            return {
                found: false,
                value: undefined,
            };
        }
        value = value[key];
    }
    return {
        found: true,
        value,
    };
}

/**
 * Reads the value at a dot path, or undefined when any part is missing.
 * @param {object} data The data to read.
 * @param {string} path The dot path.
 * @returns {*} The value.
 */
export function ValueAtPath(data, path)
{
    return LookUpPath(data, path).value;
}
