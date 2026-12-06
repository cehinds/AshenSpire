// Every localStorage key by name, from studio/config/storage.json, so no module keeps a key
// literal. Each key starts with storage.json's prefix; an unknown name throws.
import {
    ConfigSection,
    ConfigValue,
} from './studioConfig.js';

const STORAGE_FILE = 'storage';
const PREFIX_PATH = 'prefix';
const KEYS_PATH = 'keys';
const NOTE_KEY = '$note';
const prefix = ConfigValue(STORAGE_FILE, PREFIX_PATH);
const rawKeys = ConfigSection(STORAGE_FILE, KEYS_PATH);

function prefixedKeys()
{
    const built = {};
    for (const [name, suffix] of Object.entries(rawKeys))
    {
        if (name !== NOTE_KEY)
        {
            built[name] = prefix + suffix;
        }
    }
    return Object.freeze(built);
}

const fullKeys = prefixedKeys();

/** The full localStorage keys by name, as StorageKeys.draft; reading an unknown name throws. */
export const StorageKeys = new Proxy(fullKeys, {
    get(target, key)
    {
        if (typeof key !== 'string' || key in target)
        {
            return target[key];
        }
        return rawKeys[key];
    },
});

/** The full localStorage key named `name`, for a name held in data; throws when there is none. */
export function StorageKey(name)
{
    return StorageKeys[name];
}
