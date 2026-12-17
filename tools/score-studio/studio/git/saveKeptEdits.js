// Which Save results mean the edits are on disk, so a branch switch may go on.
import { StudioSaveResult } from '../../studioSave.js';

// A stale or failed save, or a download, leaves the edits unsaved on this branch.
const KEPT_RESULTS = new Set([
    StudioSaveResult.Saved,
    StudioSaveResult.Unchanged,
]);

/** True when a Save result means the edits are on disk. */
export function SaveKeptEdits(result)
{
    return KEPT_RESULTS.has(result);
}
