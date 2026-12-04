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

/** Starts the registry from the stored choices and the module flags, and keeps later choices. */
export function InitStoredFeatures(modules)
{
    const stored = ReadStoredJson(featureTable.storage, []);
    const disabled = Array.isArray(stored)
        ? stored.filter((id) => typeof id === 'string')
        : [];
    InitFeatures({
        modules,
        disabled,
    });
    SetFeaturePersistence((ids) => WriteStoredJson(featureTable.storage, ids));
}
