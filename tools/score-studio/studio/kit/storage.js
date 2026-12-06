// Every localStorage key by name, from studio/config/storage.json, so no module keeps a key
// literal. An unknown name throws instead of reading or writing under an undefined key.
import { ConfigSection } from './studioConfig.js';

const STORAGE_FILE = 'storage';
const KEYS_PATH = 'keys';

/** The keys by name, as StorageKeys.draft; reading a name the file lacks throws. */
export const StorageKeys = ConfigSection(STORAGE_FILE, KEYS_PATH);

/** The localStorage key named `name`, for a name held in data; throws when there is none. */
export function StorageKey(name)
{
    return StorageKeys[name];
}
