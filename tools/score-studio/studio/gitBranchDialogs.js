// The two branch modals: a name for a new branch, and the Manage branches list. Confirmations
// are modals; the words live in studioText deployLists.topbar.dialogs.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    BranchMatchesSearch,
    BranchSearchWords,
} from './git/branchFilter.js';
import { AskName } from './paneNameDialog.js';
import {
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNote,
    RenderRadioChoice,
    RenderSearchField,
    ShowDialog,
} from '../dialogKit.js';

const BranchField = topbarConfig.dialogFields.branch;
const BranchListUi = topbarConfig.branchList;
const DialogWords = Words.topbar.dialogs;

/** Asks for a new branch's name; resolves the trimmed name, or null when cancelled. */
export function AskNewBranchName(note = '')
{
    return AskName(
        document,
        {
            heading: DeployText(DialogWords.newBranchTitle),
            note,
            label: DeployText(DialogWords.newBranchLabel),
            confirmText: DeployText(DialogWords.create),
            cancelText: DeployText(DialogWords.cancel),
        },
        topbarConfig.featureBranchPrefix,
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

function renderBranchList(branches, current)
{
    const choices = renderBranchChoices(branches, current);
    const emptyNote = Render({
        tag: topbarConfig.tags.block,
        className: BranchListUi.noteClass,
        textContent: DeployText(DialogWords.noMatch),
        hidden: true,
    });
    const list = Render(
        {
            tag: topbarConfig.tags.block,
            className: BranchListUi.listClass,
        },
        [
            ...choices,
            emptyNote,
        ],
    );
    const showMatching = (query) =>
    {
        const words = BranchSearchWords(query);
        const shown = choices.map((choice, index) =>
        {
            const matches = BranchMatchesSearch(branches[index], words);
            choice.hidden = !matches;
            return matches;
        });
        emptyNote.hidden = shown.some(Boolean);
    };
    return {
        list,
        showMatching,
    };
}

function renderBranchSearch(onInput)
{
    return RenderSearchField({
        label: DeployText(DialogWords.searchLabel),
        placeholder: DeployText(DialogWords.searchPlaceholder),
        onInput,
    });
}

/** Lists the branches with a search box; resolves the chosen branch to switch to, or null. */
export async function ShowManageBranches(branches, current)
{
    const { list, showMatching } = renderBranchList(branches, current);
    const dialog = RenderDialog([
        RenderHeading(DeployText(DialogWords.manageTitle)),
        RenderNote(DeployText(DialogWords.manageNote)),
        renderBranchSearch(showMatching),
        list,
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
