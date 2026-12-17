// Copies a label's reference line and says so in a toast; the popover, the picker and the
// Labels window share it.
import { StudioText } from '../../../../studioText.js';
import { WorkspaceToast } from '../../kit/toast.js';
import { LabelReference } from '../labelModel.js';

const COPIED_KEY = 'workspaceDebug.popover.copied';
const FAILED_KEY = 'workspaceDebug.popover.copyFailed';

/** Puts the label's reference on the clipboard and toasts the result. */
export async function CopyReference(entry)
{
    const reference = LabelReference(entry);
    try
    {
        await navigator.clipboard.writeText(reference);
        WorkspaceToast(StudioText(COPIED_KEY, { reference }), null);
    }
    catch
    {
        WorkspaceToast(StudioText(FAILED_KEY, { reference }), null);
    }
}
