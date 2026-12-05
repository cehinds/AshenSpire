// What the layout menu and the layout manager do: apply a layout, save the arrangement under a
// name, delete one and reset. The pure layout model is panels/panelsLayoutsModel.js.
import layoutManager from '../config/layoutManager.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { Modal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import {
    ResetAllPanels,
    Say,
} from '../panels/panelsActions.js';
import {
    HasSavedLayout,
    LayoutNameProblem,
} from '../panels/panelsLayoutLibrary.js';
import {
    DeleteSavedLayout,
    ResolveWindowLayout,
    SavedLayoutEntry,
    UpsertSavedLayout,
} from '../panels/panelsLayoutsModel.js';
import { Ids } from '../panels/panelsShared.js';
import {
    ClearFoldedWithPrefix,
    GetFoldedKeys,
    GetLayoutName,
    GetPanels,
    GetSavedLayouts,
    SetFlyout,
    SetFoldedKeys,
    SetLayoutName,
    SetPanels,
    SetSavedLayouts,
} from '../panels/panelsStore.js';
import { PlaceGame } from '../topbar/runMenu.js';

export const LayoutWords = layoutManager.text;
const MESSAGE_APPLIED = layoutManager.messages.applied;
const MESSAGE_SAVED = layoutManager.messages.saved;
const MESSAGE_DELETED = layoutManager.messages.deleted;

/** One of the layout menu's words, by its name in config/layoutManager.json text. */
export function LayoutText(name, tokens)
{
    return StudioText(`${layoutManager.windowTextRoot}.${name}`, tokens);
}

/** Applies a built-in or saved layout and says so. */
export function ApplyWindowLayout(layout)
{
    const resolved = ResolveWindowLayout(layout, [...GetFoldedKeys()]);
    SetFlyout(null);
    SetFoldedKeys(resolved.foldedKeys);
    SetPanels(resolved.panels);
    SetLayoutName(layout.name);
    if (resolved.gameWhere)
    {
        PlaceGame(resolved.gameWhere);
    }
    Say(MESSAGE_APPLIED, { title: layout.name });
}

/** Deletes a saved layout by name and says so. */
export function DeleteLayoutNamed(name)
{
    SetSavedLayouts(DeleteSavedLayout(GetSavedLayouts(), name));
    Say(MESSAGE_DELETED, { title: name });
}

async function confirmedSaveName(typed, saved)
{
    if (HasSavedLayout(saved, typed))
    {
        const replace = await Modal({
            title: LayoutText(LayoutWords.overwriteTitle),
            text: LayoutText(LayoutWords.overwriteText, { name: typed }),
            confirm: LayoutText(LayoutWords.overwriteConfirm),
            danger: true,
        });
        return replace
            ? typed
            : null;
    }
    const problem = LayoutNameProblem(typed, saved);
    if (problem)
    {
        WorkspaceToast(problem, null);
        return null;
    }
    return typed;
}

/** Asks for a name, then keeps the current arrangement under it (asking before it replaces). */
export async function SaveLayoutAs()
{
    const current = GetLayoutName();
    const typed = await Modal({
        title: LayoutText(LayoutWords.saveTitle),
        text: LayoutText(LayoutWords.saveText),
        input: current ?? LayoutText(LayoutWords.suggestedName),
        confirm: LayoutText(LayoutWords.saveConfirm),
    });
    if (!typed)
    {
        return;
    }
    const name = await confirmedSaveName(typed, GetSavedLayouts());
    if (!name)
    {
        return;
    }
    const entry = SavedLayoutEntry(name, GetPanels(), [...GetFoldedKeys()]);
    SetSavedLayouts(UpsertSavedLayout(GetSavedLayouts(), entry));
    SetLayoutName(name);
    Say(MESSAGE_SAVED, { title: name });
}

/** Puts every panel back to the default layout. */
export function ResetLayout()
{
    ResetAllPanels();
    ClearFoldedWithPrefix(Ids.nodeFoldPrefix);
    WorkspaceToast(LayoutText(LayoutWords.layoutReset), null);
}
