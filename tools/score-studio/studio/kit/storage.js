// LocalStorage keys by name from studio/config/storage.json.
// Every key uses the shared prefix; an unknown name throws.
import { ConfigValue } from './studioConfig.js';

const STORAGE_FILE = 'storage';
const PREFIX_PATH = 'prefix';
const KEYS_PATH = 'keys';
const UNKNOWN_ERROR_PATH = 'unknownKeyError';
const NOTE_PREFIX = '$note';
const STRING_TYPE = 'string';
const prefix = ConfigValue(STORAGE_FILE, PREFIX_PATH);
const unknownKeyError = ConfigValue(STORAGE_FILE, UNKNOWN_ERROR_PATH);
const rawKeys = ConfigValue(STORAGE_FILE, KEYS_PATH);

function prefixedKeys()
{
    const built = {};
    for (const [name, suffix] of Object.entries(rawKeys))
    {
        if (!name.startsWith(NOTE_PREFIX))
        {
            built[name] = prefix + suffix;
        }
    }
    return Object.freeze(built);
}

const fullKeys = prefixedKeys();

/** Full localStorage keys by name, as StorageKeys.draft; reading an unknown name throws. */
export const StorageKeys = new Proxy(fullKeys, {
    get(target, key)
    {
        if (typeof key !== STRING_TYPE)
        {
            return target[key];
        }
        if (Object.hasOwn(target, key))
        {
            return target[key];
        }
        throw new Error(unknownKeyError + key);
    },
});

/** Full localStorage key named `name`, for a name held in data; throws on any unknown name. */
export function StorageKey(name)
{
    if (typeof name === STRING_TYPE && Object.hasOwn(fullKeys, name))
    {
        return fullKeys[name];
    }
    throw new Error(unknownKeyError + String(name));
}
