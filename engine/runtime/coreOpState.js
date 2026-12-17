// Checked reads and copy-on-write writes for core ops (engine/runtime/SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import stateConfig from './stateConfig.json' with { type: 'json' };
import { ReadPath, WritePath } from './statePaths.js';

const SETTINGS = catalog.settings;
const MESSAGES = SETTINGS.messages;

function isRecord(value)
{
    return value !== null
        && typeof value === SETTINGS.typeName.object
        && !Array.isArray(value);
}

function isListIndex(key, list)
{
    const index = Number(key);

    return String(index) === String(key)
        && Number.isInteger(index)
        && index >= 0
        && index < list.length;
}

function checkKey(
    key,
    keys,
    op,
)
{
    if (!SETTINGS.reservedKeys.includes(key))
    {
        return;
    }

    throw new Error(CoreMessage(MESSAGES.reservedKey, {
        op,
        path: PathText(keys),
        value: key,
    }));
}

function checkStep(
    container,
    key,
    keys,
    op,
)
{
    checkKey(
        key,
        keys,
        op,
    );

    if (Array.isArray(container) && !isListIndex(key, container))
    {
        throw new Error(CoreMessage(MESSAGES.badArrayKey, {
            op,
            path: PathText(keys),
            value: key,
        }));
    }

    if (container !== undefined && !isRecord(container) && !Array.isArray(container))
    {
        throw new Error(CoreMessage(MESSAGES.notContainer, {
            op,
            path: PathText(keys),
        }));
    }
}

function checkParentRecord(
    parent,
    keys,
    op,
)
{
    if (isRecord(parent))
    {
        return;
    }

    throw new Error(CoreMessage(MESSAGES.notRecord, {
        op,
        path: PathText(keys),
        value: JSON.stringify(parent),
    }));
}

/**
 * Joins path keys for a message.
 * @param {string[]} keys Path keys.
 * @returns {string} The dotted path.
 */
export function PathText(keys)
{
    return keys.join(stateConfig.pathSeparator);
}

/**
 * Fills a coreOps.json message template.
 * @param {string} template Message with {op}, {param}, {type}, {path} and {value} tokens.
 * @param {object} values Token name to the text it stands for.
 * @returns {string} The message.
 */
export function CoreMessage(template, values)
{
    return Object.entries(values).reduce((message, [token, value]) =>
    {
        return message.replaceAll(
            SETTINGS.tokens[token],
            String(value),
        );
    }, template);
}

/**
 * Reads the value at a path of keys.
 * @param {object} state Runtime state.
 * @param {string[]} keys Path keys.
 * @returns {*} The value, or undefined when a step is missing.
 */
export function ReadAt(state, keys)
{
    return ReadPath(state, keys);
}

/**
 * Writes a value at a path, creating missing records; lists take existing indexes only.
 * @param {object} state Runtime state (not mutated).
 * @param {string[]} keys Path keys.
 * @param {*} value New value.
 * @param {string} op Op name, for errors.
 * @returns {object} New state.
 */
export function WriteAt(
    state,
    keys,
    value,
    op,
)
{
    let container = state;

    for (const key of keys)
    {
        checkStep(
            container,
            key,
            keys,
            op,
        );
        container = container?.[key];
    }

    return WritePath(
        state,
        keys,
        value,
    );
}

/**
 * Deletes the record field at a path; a missing field changes nothing.
 * @param {object} state Runtime state (not mutated).
 * @param {string[]} keys Path keys.
 * @param {string} op Op name, for errors.
 * @returns {object} New state.
 */
export function DeleteAt(
    state,
    keys,
    op,
)
{
    const parentKeys = keys.slice(0, -1);
    const parent = ReadPath(state, parentKeys);
    const field = keys.at(-1);

    checkKey(
        field,
        keys,
        op,
    );

    if (parent === undefined || (isRecord(parent) && !Object.hasOwn(parent, field)))
    {
        return state;
    }

    checkParentRecord(
        parent,
        keys,
        op,
    );

    const kept = { ...parent };

    delete kept[field];

    return WriteAt(
        state,
        parentKeys,
        kept,
        op,
    );
}
