// What the layout manager changes: rename, copy, delete, reorder, the default choice and the
// layouts a file brings in. Each action changes the store and says so in a toast.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { Say } from '../panels/panelsActions.js';
import { IsSafePanels } from '../panels/panelsLayoutCheck.js';
import { LayoutConfig } from '../panels/panelsShared.js';
import {
    AddImportedLayouts,
    CopiedLayoutEntry,
    IsLayoutSmallEnough,
    MaxLayoutBytes,
    MoveSavedLayout,
    RenameSavedLayout,
    RoomForLayouts,
} from '../panels/panelsLayoutLibrary.js';
import {
    DeleteSavedLayout,
    LayoutKey,
} from '../panels/panelsLayoutsModel.js';
import {
    GetDefaultLayoutKey,
    GetLayoutName,
    GetSavedLayouts,
    SetDefaultLayoutKey,
    SetLayoutName,
    SetSavedLayouts,
} from '../panels/panelsStore.js';

const { messages } = layoutManager;
const NONE = 0;

function followRename(name, newName)
{
    if (GetDefaultLayoutKey() === name)
    {
        SetDefaultLayoutKey(newName);
    }
    if (GetLayoutName() === name)
    {
        SetLayoutName(newName);
    }
}

/** Gives a saved layout a new name; the default choice and the ticked layout follow it. */
export function RenameLayoutNamed(name, newName)
{
    SetSavedLayouts(RenameSavedLayout(GetSavedLayouts(), name, newName));
    followRename(name, newName);
    Say(messages.renamed, { title: name, name: newName });
}

/** Adds a saved layout made from any layout, built-in or saved, under a new name. */
export function DuplicateLayoutAs(layout, newName)
{
    SetSavedLayouts([...GetSavedLayouts(), CopiedLayoutEntry(layout, newName)]);
    Say(messages.copied, { title: layout.name, name: newName });
}

/** Deletes a saved layout by name; when it was the default, the built-in default returns. */
export function DeleteLayoutNamed(name)
{
    SetSavedLayouts(DeleteSavedLayout(GetSavedLayouts(), name));
    if (GetDefaultLayoutKey() === name)
    {
        SetDefaultLayoutKey(null);
    }
    Say(messages.deleted, { title: name });
}

/** Moves a saved layout up (-1) or down (1) the list, which sets its Ctrl+Alt+number key. */
export function MoveLayoutNamed(name, step)
{
    SetSavedLayouts(MoveSavedLayout(GetSavedLayouts(), name, step));
}

/** Makes this layout the one a fresh start and Reset layout use. */
export function SetDefaultLayout(layout)
{
    SetDefaultLayoutKey(LayoutKey(layout));
    Say(messages.madeDefault, { title: layout.name });
}

/** True when another saved layout fits; when the library is full it says so and returns false. */
export function LibraryHasRoom()
{
    if (RoomForLayouts(GetSavedLayouts()) > NONE)
    {
        return true;
    }
    Say(messages.libraryFull, { max: LayoutConfig.library.maxSavedLayouts });
    return false;
}

/** True when the layout is small enough to keep; when not, it says so and returns false. */
export function LayoutFitsLibrary(entry)
{
    if (IsLayoutSmallEnough(entry))
    {
        return true;
    }
    Say(messages.tooBig, { max: MaxLayoutBytes() });
    return false;
}

/**
 * True when these panels pass the check a reload runs on saved layouts, so a saved copy is not
 * skipped on the next start; when not, it says so and returns false.
 */
export function PanelsReloadSafely(panels)
{
    if (IsSafePanels(panels))
    {
        return true;
    }
    Say(messages.unsafe);
    return false;
}

/** Adds the imported layouts that fit, last, renamed where a name is taken; returns their names. */
export function AddLayoutsFromFile(entries)
{
    if (!LibraryHasRoom())
    {
        return [];
    }
    const before = GetSavedLayouts();
    const fitting = entries.slice(NONE, RoomForLayouts(before));
    const after = AddImportedLayouts(before, fitting);
    SetSavedLayouts(after);
    const names = after.slice(before.length).map((layout) => layout.name);
    const skipped = entries.length - fitting.length;
    Say(skipped > NONE
        ? messages.importedSkipped
        : messages.imported, {
        names: names.join(layoutManager.nameJoiner),
        skipped,
        max: LayoutConfig.library.maxSavedLayouts,
    });
    return names;
}
