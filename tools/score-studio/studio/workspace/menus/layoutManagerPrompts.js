// The questions the layout manager asks before it changes a layout: a new name, or a go-ahead
// to delete. Each resolves with the answer, or null when the person cancels.
import { Modal } from '../kit/modal.js';
import {
    CopiedLayoutEntry,
    LayoutNameProblem,
    UniqueLayoutName,
} from '../panels/panelsLayoutLibrary.js';
import { GetSavedLayouts } from '../panels/panelsStore.js';
import {
    DeleteLayoutNamed,
    DuplicateLayoutAs,
    LayoutFitsLibrary,
    LibraryHasRoom,
    RenameLayoutNamed,
} from './layoutLibraryActions.js';
import {
    ManagerText,
    ManagerWords,
} from './layoutManagerText.js';

async function askName(prompt, ignoreName)
{
    const typed = await Modal({
        title: prompt.title,
        text: prompt.text,
        input: prompt.initial,
        confirm: prompt.confirm,
    });
    if (!typed)
    {
        return null;
    }
    const problem = LayoutNameProblem(typed, GetSavedLayouts(), ignoreName);
    if (!problem)
    {
        return typed;
    }
    return askName({ ...prompt, text: problem, initial: typed }, ignoreName);
}

/** Asks for a new name for a saved layout and renames it; resolves the new name or null. */
export async function PromptRename(layout)
{
    const name = await askName({
        title: ManagerText(ManagerWords.renameTitle),
        text: ManagerText(ManagerWords.renameText, { name: layout.name }),
        initial: layout.name,
        confirm: ManagerText(ManagerWords.renameConfirm),
    }, layout.name);
    if (!name || name === layout.name)
    {
        return null;
    }
    RenameLayoutNamed(layout.name, name);
    return name;
}

/** Asks for a name for a copy of any layout and adds it; resolves the new name or null. */
export async function PromptDuplicate(layout)
{
    if (!LibraryHasRoom() || !LayoutFitsLibrary(CopiedLayoutEntry(layout, layout.name)))
    {
        return null;
    }
    const name = await askName({
        title: ManagerText(ManagerWords.copyTitle),
        text: ManagerText(ManagerWords.copyText, { name: layout.name }),
        initial: UniqueLayoutName(layout.name, GetSavedLayouts()),
        confirm: ManagerText(ManagerWords.copyConfirm),
    });
    if (!name)
    {
        return null;
    }
    DuplicateLayoutAs(layout, name);
    return name;
}

/** Asks before deleting a saved layout; resolves true when it was deleted. */
export async function PromptDelete(layout)
{
    const confirmed = await Modal({
        title: ManagerText(ManagerWords.deleteTitle),
        text: ManagerText(ManagerWords.deleteText, { name: layout.name }),
        confirm: ManagerText(ManagerWords.deleteConfirm),
        danger: true,
    });
    if (!confirmed)
    {
        return false;
    }
    DeleteLayoutNamed(layout.name);
    return true;
}
