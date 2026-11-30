// What each desktop menu entry does in the page. Native menu items and in-page entries name an
// action in menuCommands.json; this table is the code behind those names.
import { AskConfirm, FailureMessage } from './desktopDialogs.js';
import { CreateAdvancedSettings } from './advancedSettings.js';
import { CreateUpdateModal } from './desktopUpdateModal.js';
import { StudioText } from './studioText.js';

const FOLDER_FAILED_KEY = 'desktopMenu.openFailed';

async function guarded(toast, task)
{
    try
    {
        await task();
    }
    catch (error)
    {
        toast(FailureMessage(error));
    }
}

function showFailure(toast, result, fallbackKey)
{
    if (result?.ok !== false)
    {
        return;
    }
    toast(result.message || StudioText(fallbackKey));
}

function copySummary(result)
{
    return StudioText(
        'desktopMenu.copyResult',
        {
            copied: (result.copied || []).length,
            conflicts: (result.conflicts || []).length,
        },
    );
}

async function changeMode(adapter, toast, value)
{
    const modeName = StudioText(`advancedSettings.modes.${value}`);
    const confirmed = await AskConfirm(
        StudioText('advancedSettings.confirm.mode', { mode: modeName }),
        StudioText('advancedSettings.confirm.modeYes'),
        StudioText('advancedSettings.confirm.cancel'),
    );
    if (confirmed)
    {
        showFailure(toast, await adapter.setMode(value), 'advancedSettings.unavailable');
    }
}

async function copyEdits(adapter, toast)
{
    const confirmed = await AskConfirm(
        StudioText('desktopMenu.confirm.copy'),
        StudioText('desktopMenu.confirm.copyYes'),
        StudioText('desktopMenu.confirm.cancel'),
    );
    if (!confirmed)
    {
        return;
    }
    const result = await adapter.copyEditsToRepo();
    toast(result?.ok
        ? copySummary(result)
        : result?.message || StudioText('desktopMenu.copyFailed'));
}

function desktopActions(adapter, toast)
{
    return {
        desktopChannel: (entry, value) =>
            guarded(toast, async () => adapter.setChannel(value)),
        desktopMode: (entry, value) => guarded(toast, () => changeMode(adapter, toast, value)),
        desktopLinkRepo: () => guarded(
            toast,
            async () => showFailure(toast, await adapter.chooseRepoFolder(), FOLDER_FAILED_KEY),
        ),
        desktopCopyEdits: () => guarded(toast, () => copyEdits(adapter, toast)),
        desktopOpenFolder: (entry) => guarded(
            toast,
            async () => showFailure(toast, await adapter.openFolder(entry.folder), FOLDER_FAILED_KEY),
        ),
    };
}

/**
 * The action table for the menu: Advanced settings and the update check everywhere (the check
 * runs over `updateAdapter`, the bridge in the app and the page's own check on the web), the
 * other desktop actions only when `adapter` (the bridge) exists. Each action is called with its
 * table entry and a choice value.
 */
export function CreateDesktopActions({ adapter, updateAdapter, toast })
{
    const advanced = CreateAdvancedSettings({ adapter, toast });
    const updateModal = CreateUpdateModal({ adapter: updateAdapter, toast });
    const actions = {
        advancedSettings: () => advanced.open(),
        checkUpdate: () => guarded(toast, () => updateModal.open()),
    };
    if (!adapter)
    {
        return Object.freeze(actions);
    }
    return Object.freeze({ ...actions, ...desktopActions(adapter, toast) });
}
