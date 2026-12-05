// The two branch modals: a name for a new branch, and the Manage branches list. Confirmations
// are modals; the words live in studioText deployLists.topbar.dialogs.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import { AskName } from './paneNameDialog.js';
import {
    DialogValues,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    RenderRadioChoice,
    ShowDialog,
} from '../dialogKit.js';

const BranchField = topbarConfig.dialogFields.branch;
const DialogWords = Words.topbar.dialogs;

/** Asks for a new branch's name; resolves the trimmed name, or null when cancelled. */
export function AskNewBranchName()
{
    return AskName(
        document,
        {
            heading: DeployText(DialogWords.newBranchTitle),
            note: '',
            label: DeployText(DialogWords.newBranchLabel),
            confirmText: DeployText(DialogWords.create),
            cancelText: DeployText(DialogWords.cancel),
        },
        topbarConfig.newBranchPrefill,
    );
}

function renderBranchChoices(branches, current)
{
    return branches.map(branch => RenderRadioChoice({
        name: BranchField,
        value: branch,
        label: branch,
        checked: branch === current,
    }));
}

/** Lists the branches; resolves the chosen branch to switch to, or null. */
export async function ShowManageBranches(branches, current)
{
    const dialog = RenderDialog([
        RenderHeading(DeployText(DialogWords.manageTitle)),
        RenderNote(DeployText(DialogWords.manageNote)),
        ...renderBranchChoices(branches, current),
        RenderActions([
            RenderButton({
                label: DeployText(DialogWords.close),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: DeployText(DialogWords.switch),
                value: DialogValues.ok,
                primary: true,
            }),
        ]),
    ]);
    const { value, formData } = await ShowDialog(dialog);
    const chosen = formData.get(BranchField);
    return value === DialogValues.ok && chosen && chosen !== current
        ? chosen
        : null;
}
