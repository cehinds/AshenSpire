// Applying Code edits to a record that changed since the edits began (an Inspector edit, say):
// a modal asks Overwrite, Reload from the card or Cancel, so a newer change is never lost silently.
import { StudioText } from '../../../studioText.js';
import { Modal } from '../kit/modal.js';
import { IsStale, RevertEdit } from './codeApply.js';
import { DocumentOf } from './codeDocuments.js';
import { EmitCodeChange } from './codeState.js';

const ASK_ROOT = 'workspaceExplorer.code.staleAsk';
const NAME_TOKEN = 'name';
const RELOAD = 'reload';

/**
 * Resolves true when the edits may be applied: the record is unchanged, or the person chose
 * Overwrite. Reload from card drops the edits; Cancel keeps them. Both resolve false.
 */
export async function MayApplyEdits(file)
{
    if (!IsStale(file, DocumentOf(file).text))
    {
        return true;
    }
    const answer = await Modal({
        title: StudioText(`${ASK_ROOT}.title`, { [NAME_TOKEN]: file.name }),
        text: StudioText(`${ASK_ROOT}.text`),
        confirm: StudioText(`${ASK_ROOT}.overwrite`),
        danger: true,
        alternateLabel: StudioText(`${ASK_ROOT}.reload`),
        alternateValue: RELOAD,
    });
    if (answer === RELOAD)
    {
        RevertEdit(file);
        EmitCodeChange();
    }
    return answer === true;
}
