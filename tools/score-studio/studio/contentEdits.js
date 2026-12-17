// The Game rules edits that are not saved yet, as an undo snapshot: the live value of every
// changed file. Restoring puts them back and lets the sync event re-apply them to every face.
import { OpenContentStoreNow, ReloadShownSection } from '../contentEditor/contentEditor.js';
import words from './contentEdits.json' with { type: 'json' };

let restoring = false;

function dirtyFiles(store)
{
    return store
        ? store.LoadedFiles().filter((file) => file.dirty)
        : [];
}

/** { path: value } for every changed file, cloned so later edits do not reach it. */
export function ContentEditsSnapshot()
{
    const edits = {};
    for (const file of dirtyFiles(OpenContentStoreNow()))
    {
        edits[file.path] = structuredClone(file.value);
    }
    return edits;
}

/** True while a snapshot is being put back, so the change is not recorded as a new edit. */
export function IsRestoringContentEdits()
{
    return restoring;
}

function targetValue(file, edits)
{
    if (Object.hasOwn(edits, file.path))
    {
        return structuredClone(edits[file.path]);
    }
    return file.dirty
        ? file.SavedValue()
        : undefined;
}

function applyTarget(file, target)
{
    if (target === undefined || JSON.stringify(file.value) === JSON.stringify(target))
    {
        return false;
    }
    file.value = target;
    file.editRevision += 1;
    file.Refresh();
    return true;
}

/** Puts the changed files back as the snapshot held them; files it lacks revert to saved. */
export function RestoreContentEdits(edits)
{
    const store = OpenContentStoreNow();
    if (!store || !edits)
    {
        return;
    }
    restoring = true;
    try
    {
        const changed = store.LoadedFiles()
            .map((file) => applyTarget(file, targetValue(file, edits)))
            .some(Boolean);
        if (changed)
        {
            store.onChange();
            ReloadShownSection();
        }
    }
    finally
    {
        restoring = false;
    }
}

function isBranch(value)
{
    return value !== null && typeof value === words.objectType;
}

// The first leaf, in key order, whose value differs: { path, value } or null.
function firstLeafDifference(before, after, trail)
{
    if (!isBranch(before) || !isBranch(after))
    {
        return JSON.stringify(before) === JSON.stringify(after)
            ? null
            : { path: trail.join(words.pathJoin), value: after };
    }
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys)
    {
        const found = firstLeafDifference(before[key], after[key], [...trail, key]);
        if (found)
        {
            return found;
        }
    }
    return null;
}

/** The first change between two snapshots: { file, path, value }, or null when none. */
export function FirstEditDifference(before, after)
{
    const files = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const file of files)
    {
        const found = firstLeafDifference(before[file], after[file], []);
        if (found)
        {
            return { file, ...found };
        }
    }
    return null;
}
