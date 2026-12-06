// The branch control (A5): the current Git branch on the button and a menu to switch, manage and
// fetch. Switching asks in Studio's own modal (ConfirmedBranchSwitch); a server that cannot run
// git disables the control, as Studio's does. New branch uses the flow both menus share.
import topbar from '../config/topbar.json' with { type: 'json' };
import { GetBranches, PostFetch } from '../../deployClient.js';
import {
    DeployText,
    Words,
} from '../../deployText.js';
import {
    NotifyError,
    NotifySuccess,
} from '../../deployNotify.js';
import { ShowManageBranches } from '../../gitBranchDialogs.js';
import { CreateBranchFromStudio } from '../../git/newBranchFlow.js';
import { ConfirmedBranchSwitch } from '../../git/branchSwitchStudio.js';
import {
    CurrentBranch,
    SetCurrentBranch,
} from '../../git/branchState.js';
import {
    EmitStudioEvent,
    OnStudioEvent,
    StudioEventNames,
} from '../../studioEvents.js';
import { StudioUi } from '../../studioState.js';
import { KitFrame } from '../kit/kitHost.js';
import { BindStateMenu } from './stateMenu.js';

const { glyphs, ids } = topbar;
const state = {
    branches: [],
    unavailable: false,
};

/** The last part of a branch path: "feature/Foo" is "Foo". */
export function ShortBranchName(branch)
{
    return branch.split(topbar.branchPathSeparator).pop();
}

/** Writes the current branch on the button, and disables it when git cannot run. */
export function SyncBranchControl()
{
    const button = KitFrame().querySelector(`#${ids.branch}`);
    const current = CurrentBranch();
    button.querySelector(ids.branchName).textContent = ShortBranchName(current);
    button.title = state.unavailable
        ? DeployText(Words.topbar.unavailableTip)
        : current || DeployText(Words.topbar.branchTip);
    button.disabled = state.unavailable;
}

/** Reads the branch list and the current branch from the server. */
export async function RefreshBranches()
{
    const answer = await GetBranches();
    state.unavailable = answer.unavailable || !answer.ok;
    state.branches = answer.ok
        ? answer.data.branches
        : [];
    SetCurrentBranch(answer.ok
        ? answer.data.current
        : '');
    EmitStudioEvent(StudioEventNames.branch);
}

/** Fetches from origin and rereads the branches. */
export async function FetchFromOrigin()
{
    const answer = await PostFetch();
    if (!answer.ok)
    {
        NotifyError(
            DeployText(Words.topbar.toasts.failed, { error: answer.error }),
            {
                label: DeployText(Words.topbar.toasts.retry),
                run: FetchFromOrigin,
            },
        );
        return;
    }
    NotifySuccess(DeployText(Words.topbar.toasts.fetched));
    await RefreshBranches();
}

/** Lists the branches in a modal and switches to the one chosen. */
export async function ManageBranches()
{
    await RefreshBranches();
    const current = CurrentBranch();
    const chosen = await ShowManageBranches(state.branches, current);
    if (chosen)
    {
        ConfirmedBranchSwitch(chosen, current);
    }
}

function branchRows()
{
    const current = CurrentBranch();
    return state.branches.map((branch) => ({
        icon: branch === current
            ? glyphs.current
            : '',
        label: branch,
        hint: branch === current
            ? DeployText(Words.topbar.currentHint)
            : '',
        run: () => ConfirmedBranchSwitch(branch, current),
    }));
}

/** Asks for a name, creates the branch from the current one and rereads the branches. */
export function NewBranch()
{
    return CreateBranchFromStudio({ onCreated: RefreshBranches });
}

/** The branch menu rows: local branches, New branch, Manage and Fetch. */
export function BranchMenuItems()
{
    return [
        { head: DeployText(Words.topbar.branchMenuHead) },
        ...branchRows(),
        '-',
        {
            icon: glyphs.newBranch,
            label: DeployText(Words.topbar.newBranch),
            run: NewBranch,
        },
        {
            icon: glyphs.manage,
            label: DeployText(Words.topbar.manageBranches),
            run: ManageBranches,
        },
        {
            label: DeployText(Words.topbar.fetchSync),
            run: FetchFromOrigin,
        },
    ];
}

/** Binds the branch button and keeps its name current. */
export function InstallBranchControl()
{
    const button = KitFrame().querySelector(`#${ids.branch}`);
    StudioUi.gitBranchUi = { NewBranch };
    BindStateMenu(button, BranchMenuItems);
    OnStudioEvent(StudioEventNames.branch, SyncBranchControl);
    SyncBranchControl();
    return RefreshBranches();
}
