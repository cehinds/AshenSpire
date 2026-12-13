// Compare the exact snapshot that was submitted, even if the author kept typing during save.
let current;

/**
 * A project checkpoint is local to this mounted Studio session.
 * @param {string} snapshot Serialized project history state.
 * @param {boolean} saved Whether this checkpoint follows a project save.
 */
export function SetReviewCheckpoint(snapshot, saved = false)
{
    current = { snapshot, saved };
}

/**
 * Read the undoable state at open or at the last successful save.
 * @returns {object|undefined} Checkpoint when the workspace is ready.
 */
export function ReviewCheckpoint()
{
    return current;
}
