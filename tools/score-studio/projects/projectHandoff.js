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

/** Clears the marker; any draft write that succeeds calls it, since that draft is newer. */
export function ClearHandoffMarker(storage, scope)
{
    tryRemove(storage, HandoffMarkerKey(scope));
}

/**
 * At boot, before the draft restores: when the marker names the open project, the draft to
 * restore is its stored snapshot, applied in memory. Storage is not written, so a snapshot too
 * big for it still restores; the marker stays until a draft write succeeds. Null when there
 * is nothing to apply.
 */
export async function LoadHandoffDraft({
    storage,
    keys,
    activeId,
    readRecord,
    revision,
})
{
    const markedId = storage.getItem(HandoffMarkerKey(keys.scope));
    if (!markedId || markedId !== activeId)
    {
        return null;
    }
    const record = await readRecord(markedId);
    if (!record?.snapshot)
    {
        return null;
    }
    return {
        ...record.snapshot,
        studioSaveRevision: revision(),
    };
}
