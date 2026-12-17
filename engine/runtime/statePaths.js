// Dotted-path reads and copy-on-write writes over runtime state, without a deep clone.
import config from './stateConfig.json' with { type: 'json' };

function pathKeys(path)
{
    return Array.isArray(path)
        ? path
        : path.split(config.pathSeparator);
}

function isRecord(value)
{
    return value !== null
        && typeof value === config.typeName.object
        && !Array.isArray(value);
}

function copyContainer(container)
{
    return Array.isArray(container)
        ? [...container]
        : { ...container };
}

/**
 * Reads the value at a dotted path.
 * @param {object} state Runtime state.
 * @param {string|string[]} path Dotted path or its keys, e.g. "entities.player.components.combat".
 * @returns {*} The value, or undefined when any step is missing.
 */
export function ReadPath(state, path)
{
    return pathKeys(path).reduce((cursor, key) =>
    {
        return cursor == null
            ? undefined
            : cursor[key];
    }, state);
}

/**
 * Returns a copy of state with one value replaced at a dotted path.
 * @param {object} state Runtime state (not mutated).
 * @param {string|string[]} path Dotted path, or its keys.
 * @param {*} value New value.
 * @returns {object} New state; branches off the path stay the same objects.
 */
export function WritePath(
    state,
    path,
    value,
)
{
    const keys = pathKeys(path);
    const nextState = copyContainer(state);
    let cursor = nextState;

    for (const key of keys.slice(0, -1))
    {
        cursor[key] = copyContainer(cursor[key]);
        cursor = cursor[key];
    }

    cursor[keys.at(-1)] = value;

    return nextState;
}

/**
 * Returns a copy of state with one value set at a path of records; a step on the path that is
 * missing, an array or a plain value becomes an empty record first.
 * @param {object} state Runtime state (not mutated).
 * @param {string|string[]} path Dotted path, or its keys.
 * @param {*} value New value.
 * @returns {object} New state; branches off the path stay the same objects.
 */
export function SetRecordPath(
    state,
    path,
    value,
)
{
    const keys = pathKeys(path);
    const nextState = { ...state };
    let cursor = nextState;

    for (const key of keys.slice(0, -1))
    {
        cursor[key] = isRecord(cursor[key])
            ? { ...cursor[key] }
            : {};
        cursor = cursor[key];
    }

    cursor[keys.at(-1)] = value;

    return nextState;
}
