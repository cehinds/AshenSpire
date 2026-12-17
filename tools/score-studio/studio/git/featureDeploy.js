// Run for the Feature branch target: make sure a feature branch is checked out (offering New
// branch when it is not), then ask the server to commit Studio's saved files and push it.
// It never opens a pull request; Publish does that.
import topbarConfig from '../deployTopbar.json' with { type: 'json' };
import { PostFeatureDeploy } from '../deployClient.js';
import {
    DeployPluralText,
    DeployText,
    Words,
} from '../deployText.js';
import {
    NotifyError,
    NotifyInfo,
    NotifySuccess,
} from '../deployNotify.js';
import { IsDirty } from '../history.js';
import { CurrentBranch } from './branchState.js';
import { CreateBranchFromStudio } from './newBranchFlow.js';

const NO_FILES = 0;
const COMMIT_START = 0;
const ToastWords = Words.topbar.toasts;
const PageDeps = {
    currentBranch: CurrentBranch,
    createBranch: CreateBranchFromStudio,
    deploy: PostFeatureDeploy,
    isDirty: IsDirty,
    notifyError: NotifyError,
    notifyInfo: NotifyInfo,
    notifySuccess: NotifySuccess,
};

function isFeatureBranch(branch)
{
    return branch.startsWith(topbarConfig.featureBranchPrefix);
}

/** The feature branch to deploy: the current one, or a new one the person names; else null. */
async function featureBranchToDeploy(onBranchChanged, deps)
{
    const current = deps.currentBranch();
    if (isFeatureBranch(current))
    {
        return current;
    }
    return deps.createBranch({
        onCreated: onBranchChanged,
        note: DeployText(Words.topbar.dialogs.deployNewBranchNote, { branch: current }),
    });
}

function successText(data)
{
    const tokens = {
        commit: data.commit.slice(COMMIT_START, topbarConfig.commitShortLength),
        branch: data.branch,
        count: data.files.length,
    };
    return data.committed && data.files.length > NO_FILES
        ? DeployPluralText(ToastWords.deployed, data.files.length, tokens)
        : DeployText(ToastWords.deployedNothing, tokens);
}

/**
 * Deploys the saved work to a feature branch; onBranchChanged runs after a branch is created.
 * Resolves the server's answer data, or null when cancelled or refused.
 */
export async function DeployToFeatureBranch(onBranchChanged, deps = PageDeps)
{
    const branch = await featureBranchToDeploy(onBranchChanged, deps);
    if (!branch)
    {
        return null;
    }
    if (deps.isDirty())
    {
        deps.notifyInfo(DeployText(ToastWords.deployUnsaved));
    }
    const answer = await deps.deploy();
    if (!answer.ok)
    {
        deps.notifyError(
            DeployText(ToastWords.deployFailed, { error: answer.error }),
            {
                label: DeployText(ToastWords.retry),
                run: () => DeployToFeatureBranch(onBranchChanged, deps),
            },
        );
        return null;
    }
    deps.notifySuccess(successText(answer.data));
    return answer.data;
}
