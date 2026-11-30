// The reload handoff: after an explicit Save the draft a reload restores from must hold the saved
// project. If it cannot be written and read back, a marker tells the next boot to restore the
// saved project snapshot instead of a stale draft.
import { ProjectStorageNames } from './projectFormat.js';

/** The storage key of the marker, scoped like the draft key. */
export function HandoffMarkerKey(scope)
{
    return `${ProjectStorageNames.handoffName}${scope}`;
}

function tryWrite(storage, key, text)
{
    try
    {
        storage.setItem(key, text);
        return storage.getItem(key) === text;
    }
    catch
    {
        return false;
    }
}

function tryRemove(storage, key)
{
    try
    {
        storage.removeItem(key);
    }
    catch
    {
        // Nothing to clear when storage is unavailable.
    }
}

/**
 * Writes the draft and reads it back; true when it holds. On failure the stale draft is dropped
 * and the marker names the project, so boot restores that project's saved snapshot.
 */
export function WriteReloadHandoff({
    storage,
    keys,
    draft,
    projectId,
})
{
    const markerKey = HandoffMarkerKey(keys.scope);
    if (tryWrite(storage, keys.draft, JSON.stringify(draft)))
    {
        tryRemove(storage, markerKey);
        return true;
    }
    tryRemove(storage, keys.draft);
    tryWrite(storage, markerKey, projectId);
    return false;
}

/**
 * At boot, before the draft restores: when the marker names the open project, its stored
 * snapshot becomes the draft. readRecord(id) gives the stored record or null.
 */
export async function ReconcileHandoff({
    storage,
    keys,
    activeId,
    readRecord,
    revision,
})
{
    const markerKey = HandoffMarkerKey(keys.scope);
    const markedId = storage.getItem(markerKey);
    if (!markedId || markedId !== activeId)
    {
        return false;
    }
    const record = await readRecord(markedId);
    if (!record?.snapshot)
    {
        return false;
    }
    const draft = {
        ...record.snapshot,
        studioSaveRevision: revision(),
    };
    if (!tryWrite(storage, keys.draft, JSON.stringify(draft)))
    {
        return false;
    }
    tryRemove(storage, markerKey);
    return true;
}
