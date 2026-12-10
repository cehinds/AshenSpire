// Reads and writes one key of a JSON file named by a keyed path (file.json#key).
// Browser-safe: the editor server and the offline Studio share it.
import config from './keyedPath.json' with { type: 'json' };

const TOKEN = new RegExp(config.tokenPattern, config.tokenFlags);
const NO_KEY = undefined;
const NOT_FOUND = -1;
const AFTER_SEPARATOR = 1;

/**
 * Splits `file.json#key` into { file, key }; a path without the separator has no key.
 * @param {string} path
 * @returns {{ file: string, key: string | undefined }}
 */
export function ParseKeyedPath(path)
{
    const text = String(path ?? '');
    const cut = text.lastIndexOf(config.separator);
    if (cut === NOT_FOUND)
    {
        return {
            file: text,
            key: NO_KEY,
        };
    }
    return {
        file: text.slice(0, cut),
        key: text.slice(cut + AFTER_SEPARATOR),
    };
}

/**
 * `file.json#key` from its two parts.
 * @param {string} file
 * @param {string} key
 * @returns {string}
 */
export function JoinKeyedPath(file, key)
{
    return `${file}${config.separator}${key}`;
}

/**
 * The pretty JSON text of a value, with one trailing line end.
 * @param {unknown} value
 * @returns {string}
 */
export function ValueText(value)
{
    return `${
        JSON.stringify(
            value,
            null,
            config.jsonIndent,
        )
    }${config.lineEnd}`;
}

// Fills each {name} in a message from `values`; an unknown name stays as written.
function FillTemplate(template, values)
{
    return template.replace(TOKEN, (token, name) => String(values[name] ?? token));
}

function parseModule(fileText, file)
{
    try
    {
        return JSON.parse(fileText);
    }
    catch (error)
    {
        throw new Error(FillTemplate(config.messages.notJson, {
            file,
            error: error.message,
        }));
    }
}

/**
 * The text of one key's value in a module file's text; throws when the key is missing.
 * @param {string} fileText
 * @param {{ file: string, key: string }} target
 * @returns {string}
 */
export function ReadKeyText(fileText, target)
{
    const module = parseModule(fileText, target.file);
    if (!Object.hasOwn(module, target.key))
    {
        throw new Error(FillTemplate(config.messages.noKey, target));
    }
    return ValueText(module[target.key]);
}

/**
 * A module file's text with one key's value replaced by the parsed `valueText`; other keys keep
 * their order and text.
 * @param {string} fileText
 * @param {{ file: string, key: string }} target
 * @param {string} valueText
 * @returns {string}
 */
export function WriteKeyText(
    fileText,
    target,
    valueText,
)
{
    const module = parseModule(fileText, target.file);
    if (!Object.hasOwn(module, target.key))
    {
        throw new Error(FillTemplate(config.messages.noKey, target));
    }
    module[target.key] = JSON.parse(valueText);
    return ValueText(module);
}
