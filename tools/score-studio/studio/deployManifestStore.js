// The local deploy manifest kept in this browser until it is deployed: read once, changed through
// pure updates from deployManifest.js, saved after each change and announced to listeners.
import manifestConfig from './deployManifest.json' with { type: 'json' };
import {
    IsDeployed,
    ParseDeploy,
    ToggleDeployed,
} from './deployManifest.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from './studioEnv.js';

const listeners = new Set();
let deploy = ParseDeploy(ReadStoredJson(manifestConfig.storageName, null));

export function CurrentDeploy()
{
    return deploy;
}

/** Calls `listener(deploy)` after every change; returns the function that stops it. */
export function OnDeployManifestChanged(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Replaces the deploy with `update(deploy)`, saves it and tells the listeners. */
export function UpdateDeploy(update)
{
    deploy = update(deploy);
    WriteStoredJson(manifestConfig.storageName, deploy);
    listeners.forEach(listener => listener(deploy));
    return deploy;
}

/** Adds the list to the local deploy, or removes it; true when it is now deployed. */
export function ToggleLocalDeployList(entry)
{
    const next = UpdateDeploy(current => ToggleDeployed(current, entry));
    return IsDeployed(next, entry.id);
}
