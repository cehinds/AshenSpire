// What Run does for each run target action, shared by every Run control. A control passes
// `showPlay` (opens the game) and `onBranchChanged` (after a feature-branch deploy).
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { DeleteLocalDeploy } from './deployClient.js';
import { ApplyDeploySummary } from './deployStatus.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import {
    NotifyError,
    NotifyInfo,
} from './deployNotify.js';
import { DeployToFeatureBranch } from './git/featureDeploy.js';
import {
    BuildProjectOverlayForPlay,
    ClearProjectOverlay,
} from './projectOverlayRun.js';
import { StudioUi } from './studioState.js';

const { actions: Actions } = topbarConfig;

function toast(words, tokens)
{
    return DeployText(words, tokens);
}

function targetLabel(target)
{
    return DeployText(Words.topbar.targets[target.id].label);
}

async function restoreStock()
{
    const answer = await DeleteLocalDeploy();
    if (!answer.ok)
    {
        NotifyError(toast(Words.topbar.toasts.runFailed, { error: answer.error }));
        return false;
    }
    ApplyDeploySummary(answer.data.summary);
    await ClearProjectOverlay();
    return true;
}

// What Run does for each target action; add a target action by adding a row.
const RunActions = Object.freeze({
    [Actions.openUrl]: async (control, target) =>
    {
        window.open(target.url, topbarConfig.openUrlTarget, topbarConfig.openUrlFeatures);
        NotifyInfo(toast(Words.topbar.toasts.runUrl, { target: targetLabel(target) }));
    },
    [Actions.featureBranch]: async (control) =>
    {
        await DeployToFeatureBranch(control.onBranchChanged);
    },
    [Actions.stock]: async (control) =>
    {
        if (await restoreStock())
        {
            control.showPlay();
            NotifyInfo(toast(Words.topbar.toasts.runStock));
        }
    },
    [Actions.localOverlay]: async (control) =>
    {
        control.showPlay();
        NotifyInfo(toast(Words.topbar.toasts.runLocal));
    },
    [Actions.projectOverlay]: async (control) =>
    {
        if (await BuildProjectOverlayForPlay())
        {
            control.showPlay();
            NotifyInfo(toast(
                Words.topbar.toasts.runOverlay,
                { project: StudioUi.projectSession.Name },
            ));
        }
    },
});

/** Runs a run target's action; `control` is { showPlay, onBranchChanged }. */
export async function RunTargetAction(target, control)
{
    await RunActions[target.action](control, target);
}
