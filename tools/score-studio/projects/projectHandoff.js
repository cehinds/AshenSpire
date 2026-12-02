// The reload handoff: after an explicit Save the draft a reload restores from must hold the saved
// project. If it cannot be written and read back, a marker tells the next boot to restore the
// saved project snapshot instead of a stale draft.
import { ProjectStorageNames } from './projectFormat.js';

/** The storage key of the marker, scoped like the draft key. */
export function HandoffMarkerKey(scope)
{
    return `${ProjectStorageNames.handoffName}${scope}`;
}

function cleanKey(scope)
{
    return `${ProjectStorageNames.cleanName}${scope}`;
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

/** Writes the draft and reads it back without touching an older one on failure; true when held. */
export function TryWriteReloadDraft({
    storage,
    keys,
    draft,
})
{
    if (!tryWrite(storage, keys.draft, JSON.stringify(draft)))
    {
        return false;
    }
    tryRemove(storage, HandoffMarkerKey(keys.scope));
    tryRemove(storage, cleanKey(keys.scope));
    return true;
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
    tryRemove(storage, cleanKey(keys.scope));
    if (tryWrite(storage, keys.draft, JSON.stringify(draft)))
    {
        tryRemove(storage, markerKey);
        return true;
    }
    // Write the marker before the stale draft goes; if storage is too full, retry once freed.
    const marked = tryWrite(storage, markerKey, projectId);
    tryRemove(storage, keys.draft);
    if (!marked)
    {
        tryWrite(storage, markerKey, projectId);
    }
    return false;
}

/** Clears the markers; any draft write that succeeds calls it, since that draft is newer. */
export function ClearHandoffMarker(storage, scope)
{
    tryRemove(storage, HandoffMarkerKey(scope));
    tryRemove(storage, cleanKey(scope));
}

/** Drops the draft on purpose: the workspace matches the game, so boot restores no snapshot. */
export function ClearDraftAsClean(storage, keys)
{
    tryRemove(storage, keys.draft);
    tryRemove(storage, HandoffMarkerKey(keys.scope));
    tryWrite(storage, cleanKey(keys.scope), ProjectStorageNames.switchedValue);
}

/**
 * At boot, before the draft restores: when the marker names the open project, or a saved
 * project has no draft it did not clear on purpose, its stored snapshot is the draft,
 * applied in memory. Storage is not written, so a snapshot too big for it still restores;
 * the marker stays until a draft write succeeds. Null when there is nothing to apply.
 */
function handoffTarget(storage, keys, activeId, defaultId)
{
    const markedId = storage.getItem(HandoffMarkerKey(keys.scope));
    if (markedId && markedId === activeId)
    {
        return markedId;
    }
    // No draft at all for a saved project: its stored snapshot is the only copy to restore.
    const draftMissing = Boolean(keys.draft) && storage.getItem(keys.draft) === null;
    const clearedOnPurpose = storage.getItem(cleanKey(keys.scope)) !== null;
    const isProject = Boolean(activeId) && activeId !== defaultId;
    return draftMissing && isProject && !clearedOnPurpose
        ? activeId
        : null;
}

export async function LoadHandoffDraft({
    storage,
    keys,
    activeId,
    defaultId,
    readRecord,
    revision,
})
{
    const targetId = handoffTarget(
        storage,
        keys,
        activeId,
        defaultId,
    );
    if (!targetId)
    {
        return null;
    }
    const record = await readRecord(targetId);
    if (!record?.snapshot)
    {
        return null;
    }
    return {
        ...record.snapshot,
        studioSaveRevision: revision(),
    };
}
