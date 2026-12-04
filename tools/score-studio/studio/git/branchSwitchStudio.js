// The branch switch with Studio's own parts: its modal, Save, the server's git route, its draft.
import { StudioText } from '../../studioText.js';
import { StudioSaveResult } from '../../studioSave.js';
import { StudioUi } from '../studioState.js';
import { DiscardDraft } from '../draft.js';
import { IsDirty } from '../history.js';
import { PostSwitchBranch } from '../deployClient.js';
import { NotifyError } from '../deployNotify.js';
import { SwitchBranch } from './branchSwitch.js';
import { AskChoice } from './choiceModal.js';

async function saveFirst()
{
    const outcome = await StudioUi.studioSaveUi.save();
    return outcome.result !== StudioSaveResult.Failed;
}

/** Confirms in a modal, switches the branch, then reloads Studio from it. */
export function ConfirmedBranchSwitch(branch, current)
{
    return SwitchBranch({
        branch,
        current,
        deps: {
            isDirty: IsDirty,
            ask: (request) => AskChoice(document, request),
            save: saveFirst,
            switchRequest: PostSwitchBranch,
            discardDraft: DiscardDraft,
            reload: () => location.reload(),
            notifyError: NotifyError,
            text: StudioText,
        },
    });
}
