// Deep equality for runtime values, which are JSON trees: object key order is not semantic.
import config from './stateConfig.json' with { type: 'json' };

function isContainer(value)
{
    return value !== null && typeof value === config.typeName.object;
}

function sameShape(left, right)
{
    return isContainer(left)
        && isContainer(right)
        && Array.isArray(left) === Array.isArray(right);
}

/**
 * Compares two JSON values deeply.
 * @param {*} left First value.
 * @param {*} right Second value.
 * @returns {boolean} True when both hold the same JSON.
 */
export function JsonEqual(left, right)
{
    if (Object.is(left, right))
    {
        return true;
    }

    if (!sameShape(left, right))
    {
        return false;
    }

    const keys = Object.keys(left);

    return keys.length === Object.keys(right).length
        && keys.every((key) =>
        {
            return Object.hasOwn(right, key) && JsonEqual(left[key], right[key]);
        });
}
