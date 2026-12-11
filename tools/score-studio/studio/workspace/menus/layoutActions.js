// What the layout menu does: apply a layout, save the arrangement under a
// name and reset. The pure layout model is panels/panelsLayoutsModel.js.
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
    ResolveWindowLayout,
    SavedLayoutEntry,
    UpsertSavedLayout,
} from '../panels/panelsLayoutsModel.js';
import {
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
import { DefaultLayoutDocument } from '../settings/layoutDefaults.js';
import { SaveDefaultLayout } from '../settings/defaultLayoutSave.js';
import { PlaceGame } from '../topbar/runMenu.js';
import {
    LayoutFitsLibrary,
    LibraryHasRoom,
    PanelsReloadSafely,
} from './layoutLibraryActions.js';

export const LayoutWords = layoutManager.text;
const MESSAGE_APPLIED = layoutManager.messages.applied;
const MESSAGE_SAVED = layoutManager.messages.saved;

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
    if (!problem && !LibraryHasRoom())
    {
        return null;
    }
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
    if (!PanelsReloadSafely(GetPanels()))
    {
        return;
    }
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
    if (!LayoutFitsLibrary(entry))
    {
        return;
    }
    SetSavedLayouts(UpsertSavedLayout(GetSavedLayouts(), entry));
    SetLayoutName(name);
    Say(MESSAGE_SAVED, { title: name });
}

/** After a confirm, writes the arranged workspace to the default layout file. */
export async function SaveLayoutAsDefault()
{
    if (!PanelsReloadSafely(GetPanels()))
    {
        return;
    }
    const confirmed = await Modal({
        title: LayoutText(LayoutWords.saveDefaultTitle),
        text: LayoutText(LayoutWords.saveDefaultText),
        confirm: LayoutText(LayoutWords.saveDefaultConfirm),
    });
    if (!confirmed)
    {
        return;
    }
    const { panels, folded } = SavedLayoutEntry('', GetPanels(), [...GetFoldedKeys()]);
    try
    {
        await SaveDefaultLayout({
            ...DefaultLayoutDocument(),
            panels,
            folded,
        });
        WorkspaceToast(LayoutText(LayoutWords.defaultSaved), null);
    }
    catch (error)
    {
        WorkspaceToast(LayoutText(LayoutWords.defaultFailed, { error: error.message }), null);
    }
}

/** Puts every panel back to the default layout (the chosen one, else the built-in). */
export function ResetLayout()
{
    ResetAllPanels();
    WorkspaceToast(LayoutText(LayoutWords.layoutReset), null);
}
