// What the dialog menu entries do in the page. Native menu items and in-page entries name an
// action in menuCommands.json; this table is the code behind those names.
import { FailureMessage } from './desktopDialogs.js';
import { CreateAdvancedSettings } from './advancedSettings.js';
import { CreateUpdateModal } from './desktopUpdateModal.js';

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

/**
 * The actions of the Advanced settings and update-check entries. The update check runs over
 * `updateAdapter` (the bridge in the app, the page's own check on the web); Advanced settings
 * shows its desktop rows only when `adapter` (the bridge) exists. Each action is called with its
 * table entry.
 */
export function CreateDesktopActions({ adapter, updateAdapter, toast })
{
    const advanced = CreateAdvancedSettings({ adapter, toast });
    const updateModal = CreateUpdateModal({ adapter: updateAdapter, toast });
    return Object.freeze({
        advancedSettings: () => advanced.open(),
        checkUpdate: () => guarded(toast, () => updateModal.open()),
    });
}
