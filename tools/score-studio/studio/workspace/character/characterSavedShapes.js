// What each character override looked like when the draft last held it, so the inspector shows
// Unsaved only for edits made since then.
const savedShapes = new Map();

function shapeOf(override)
{
    return JSON.stringify(override);
}

/** Remembers one override as saved. */
export function MarkCharacterSaved(override)
{
    savedShapes.set(override.id, shapeOf(override));
}

/** Remembers every override as saved, as after a draft or project loads. */
export function MarkCharactersSaved(overrides)
{
    savedShapes.clear();
    (overrides || []).forEach(MarkCharacterSaved);
}

/** True when the override differs from what the draft last held. */
export function CharacterChangedSinceSave(override)
{
    return savedShapes.get(override.id) !== shapeOf(override);
}
