// What the Deploy & Lists pane's buttons do: deploy and play, reset to stock, promote into the
// repo files, and the per-list Save, Save as and Export. Server calls go through deployClient.js.
import manifestConfig from './deployManifest.json' with { type: 'json' };
import {
    DeleteLocalDeploy,
    LoadDeployConfig,
    PostLocalDeploy,
    PostPromote,
} from './deployClient.js';
import {
    BuildManifest,
    EmptyDeploy,
} from './deployManifest.js';
import {
    CurrentDeploy,
    ToggleLocalDeployList,
    UpdateDeploy,
} from './deployManifestStore.js';
import { ApplyDeploySummary } from './deployStatus.js';
import {
    DeployText,
    DeployPluralText,
    Words,
} from './deployText.js';
import {
    NotifyError,
    NotifyInfo,
    NotifySuccess,
} from './deployNotify.js';
import {
    OpenPublish,
    SwitchToPlay,
} from './deployNavigation.js';
import { AskPromote } from './deployPromoteDialog.js';
import { PromoteWithCurrentLists } from './deployPromoteFlow.js';
import {
    CloneDeployList,
    ExportDeployList,
    FindDeployList,
    SaveDeployLists,
    TargetPath,
} from './deployListsSource.js';
import { AskName } from './paneNameDialog.js';
import { ReloadPlayView } from './playView.js';
import { StudioSaveResult } from '../studioSave.js';

const RefusedResults = Object.freeze([
    StudioSaveResult.Failed,
    StudioSaveResult.Stale,
]);

const ToastWords = Words.pane.toasts;
const ActionWords = Words.pane.actions;
const SaveAsWords = Words.pane.saveAs;
const StrategyKey = manifestConfig.stateKeys.mergeStrategy;

function retryOffer(run)
{
    return {
        label: DeployText(ToastWords.retry),
        run,
    };
}

// Some kinds reach the local build before the game reads them.
// Say so, rather than imply that play changed.
async function noteKindsNotInGame(manifest)
{
    const config = await LoadDeployConfig();
    const consumers = new Set(config?.gameConsumers?.value ?? []);
    const separator = manifestConfig.consumerSeparator;
    const unused = manifest.lists.filter(list =>
        !consumers.has([list.kind, list.deployMode].join(separator))
    );
    if (!unused.length)
    {
        return;
    }
    const names = unused.map(list => list.name).join(manifestConfig.nameListSeparator);
    NotifyInfo(DeployText(ToastWords.notInGame, { names }));
}

/** Writes the local deploy to the server, then reloads Play so it reads the overlay. */
export async function DeployAndPlay()
{
    const deploy = CurrentDeploy();
    const manifest = BuildManifest(deploy, FindDeployList);
    if (!manifest.lists.length)
    {
        NotifyInfo(DeployText(ToastWords.nothingToDeploy));
        return;
    }
    const answer = await PostLocalDeploy(manifest);
    if (!answer.ok)
    {
        NotifyError(
            DeployText(ToastWords.deployFailed, { error: answer.error }),
            retryOffer(DeployAndPlay),
        );
        return;
    }
    ApplyDeploySummary(answer.data.summary);
    ReloadPlayView();
    NotifySuccess(
        DeployPluralText(ToastWords.deployed, manifest.lists.length),
        {
            label: DeployText(ToastWords.switchToPlay),
            run: () => SwitchToPlay(false),
        },
    );
    await noteKindsNotInGame(manifest);
}

/** Takes the local deploy off the server and out of this browser's manifest. */
export async function ResetDeploy()
{
    const answer = await DeleteLocalDeploy();
    if (!answer.ok)
    {
        NotifyError(
            DeployText(ToastWords.resetFailed, { error: answer.error }),
            retryOffer(ResetDeploy),
        );
        return;
    }
    ApplyDeploySummary(answer.data.summary);
    UpdateDeploy(current => ({
        ...EmptyDeploy(),
        [StrategyKey]: current[StrategyKey],
    }));
    ReloadPlayView();
    NotifySuccess(DeployText(ToastWords.reset));
}

/** Asks which deployed lists to promote, writes them, and offers Publish to dev. */
export async function PromoteDeployedLists(routeTable)
{
    const lists = CurrentDeploy().lists
        .map(entry => FindDeployList(entry.kind, entry.id))
        .filter(Boolean);
    const chosen = await AskPromote(lists, routeTable);
    if (!chosen?.length)
    {
        return;
    }
    const answer = await PromoteWithCurrentLists({
        manifest: BuildManifest(CurrentDeploy(), FindDeployList),
        chosen,
        postDeploy: PostLocalDeploy,
        postPromote: PostPromote,
    });
    if (!answer.ok)
    {
        NotifyError(
            DeployText(ToastWords.promoteFailed, { error: answer.error }),
            retryOffer(() => PromoteDeployedLists(routeTable)),
        );
        return;
    }
    ApplyDeploySummary(answer.deployed.data.summary);
    NotifySuccess(
        DeployPluralText(ToastWords.promoted, chosen.length),
        {
            label: DeployText(ToastWords.publish),
            run: OpenPublish,
        },
    );
}

/** Saves the Studio's files and says where the list lives. */
export async function SaveList(list, routeTable)
{
    try
    {
        const outcome = await SaveDeployLists();
        if (RefusedResults.includes(outcome?.result))
        {
            throw new Error(outcome.detail ?? outcome.message ?? outcome.result);
        }
        NotifySuccess(DeployText(
            ActionWords.saved,
            {
                name: list.name,
                path: TargetPath(list.kind, routeTable),
            },
        ));
    }
    catch (error)
    {
        NotifyError(DeployText(
            ActionWords.saveFailed,
            {
                name: list.name,
                error: error.message,
            },
        ));
    }
}

/** Asks for a name and clones the list; resolves the new list, or null when cancelled. */
export async function SaveListAs(list)
{
    const suggestion = [
        list.name,
        DeployText(ActionWords.copySuffix),
    ].join(manifestConfig.nameSeparator);
    const name = await AskName(
        document,
        {
            heading: DeployText(SaveAsWords.heading),
            note: DeployText(SaveAsWords.note),
            label: DeployText(SaveAsWords.label),
            confirmText: DeployText(SaveAsWords.confirm),
            cancelText: DeployText(SaveAsWords.cancel),
        },
        suggestion,
    );
    const copy = name
        ? CloneDeployList(list.kind, list.id, name)
        : null;
    if (copy)
    {
        NotifySuccess(DeployText(
            ActionWords.cloned,
            {
                name: list.name,
                copy: copy.name,
            },
        ));
    }
    return copy;
}

export function ExportList(list)
{
    ExportDeployList(list);
    NotifyInfo(DeployText(ActionWords.exported, { name: list.name }));
}

/** Adds the list to the local deploy, or takes it out, and says which. */
export function ToggleDeploy(list)
{
    const isNowDeployed = ToggleLocalDeployList({
        id: list.id,
        kind: list.kind,
        deployMode: list.deployMode,
    });
    NotifyInfo(DeployText(
        isNowDeployed
            ? ToastWords.added
            : ToastWords.removed,
        { name: list.name },
    ));
}
