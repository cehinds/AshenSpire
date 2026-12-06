// Closing a Code tab that has edits not applied: a modal asks Apply, Discard or Cancel, so the
// edits are never lost silently. A file whose edits fail the check stays open with its problem.
import { StudioText } from '../../../studioText.js';
import { Toast } from '../../toast.js';
import { Modal } from '../kit/modal.js';
import { ApplyEditAsync } from './codeApply.js';
import { MayApplyEdits } from './codeConflict.js';
import { DocumentOf } from './codeDocuments.js';
import {
    CloseTab,
    DraftOf,
    EmitCodeChange,
    IsDirty,
} from './codeState.js';

const ASK_ROOT = 'workspaceExplorer.code.closeAsk';
const APPLIED_KEY = 'editorDock.cardJson.applied';
const NAME_TOKEN = 'name';
const DISCARD = 'discard';
const APPLY = 'apply';

/** Resolves 'apply', 'discard' or null (cancelled) after asking about the file's edits. */
export async function AskCloseDirty(file)
{
    const tokens = { [NAME_TOKEN]: file.name };
    const answer = await Modal({
        title: StudioText(`${ASK_ROOT}.title`, tokens),
        text: StudioText(`${ASK_ROOT}.text`, tokens),
        confirm: StudioText(`${ASK_ROOT}.apply`),
        alternateLabel: StudioText(`${ASK_ROOT}.discard`),
        alternateValue: DISCARD,
    });
    if (!answer)
    {
        return null;
    }
    return answer === DISCARD
        ? DISCARD
        : APPLY;
}

async function applyThenClose(file)
{
    if (!(await MayApplyEdits(file)))
    {
        return;
    }
    const result = await ApplyEditAsync(file, DocumentOf(file), DraftOf(file.path));
    if (!result.ok)
    {
        EmitCodeChange();
        return;
    }
    Toast(StudioText(APPLIED_KEY, { name: result.name }));
    CloseTab(file.path);
}

/** Closes the tab; a file with edits not applied asks first. */
export async function RequestCloseTab(file)
{
    if (!IsDirty(file.path))
    {
        CloseTab(file.path);
        return;
    }
    const choice = await AskCloseDirty(file);
    if (choice === DISCARD)
    {
        CloseTab(file.path);
        return;
    }
    if (choice === APPLY)
    {
        await applyThenClose(file);
    }
}
