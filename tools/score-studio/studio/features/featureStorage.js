// Keeps the features switched off in Settings between sessions, and hands the module flags of
// studioModules.json to the registry at boot.
import featureTable from './features.json' with { type: 'json' };
import {
    InitFeatures,
    SetFeaturePersistence,
} from './featureRegistry.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';

// A bare array is the first version of the stored list: the ids switched off.
function idList(value)
{
    return Array.isArray(value)
        ? value.filter((id) => typeof id === 'string')
        : [];
}

/** Starts the registry from the stored choices and the module flags, and keeps later choices. */
export function InitStoredFeatures(modules)
{
    const stored = ReadStoredJson(featureTable.storage, {});
    InitFeatures({
        modules,
        disabled: idList(Array.isArray(stored)
            ? stored
            : stored?.disabled),
        enabled: idList(stored?.enabled),
    });
    SetFeaturePersistence((disabled, enabled) => WriteStoredJson(featureTable.storage, {
        disabled,
        enabled,
    }));
}
