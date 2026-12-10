// Drops the records a project removed, kind by kind, as the registry's removals list them.
import {
    OverlayError,
    OverlayMessageKeys,
} from './project-overlay-config.mjs';

/**
 * Applies the project's removed records to the overlay copy.
 * @param {object} context The assembly context.
 * @returns {void}
 */
export function ApplyRemovals(context)
{
    const removed = context.payload.removedRecords ?? {};
    for (const [kind, ids] of Object.entries(removed))
    {
        if (ids.length)
        {
            throw OverlayError(OverlayMessageKeys.unknownRemovalKind, { kind });
        }
    }
}
