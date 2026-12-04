// What the Deploy & Lists pane's controls do: one table, action id to the Studio function.
// Rows pass their id and kind; the Studio's own list is looked up here, so the real functions
// (deployPaneActions.js, deployListsSource.js, the manifest store) do the work and show their toasts.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DeployAndPlay,
    ExportList,
    PromoteDeployedLists,
    ResetDeploy,
    SaveList,
    SaveListAs,
    ToggleDeploy,
} from '../../deployPaneActions.js';
import {
    MoveDeployed,
    SetDeployMode,
    SetMergeStrategy,
} from '../../deployManifest.js';
import { CurrentDeploy, UpdateDeploy } from '../../deployManifestStore.js';
import {
    FindDeployList,
    RemoveDeployEntry,
    RenameDeployList,
    SetListDeployMode,
} from '../../deployListsSource.js';
import { Modal } from '../kit/modal.js';
import { DeployPaneState, RequestDeployRedraw } from './deployState.js';

const { textKeys, kinds } = deployConfig;

function onStudioList(run)
{
    return (row, ...rest) =>
    {
        const list = FindDeployList(row.kind, row.id);
        return list
            ? run(list, ...rest)
            : undefined;
    };
}

async function renameList(list)
{
    const kindKey = list.kind === kinds.deck
        ? textKeys.kindDeck
        : textKeys.kindLoadout;
    const name = await Modal({
        title: StudioText(textKeys.renameTitle, { kind: StudioText(kindKey) }),
        input: list.name,
        confirm: StudioText(textKeys.renameConfirm),
    });
    if (name && name !== list.name)
    {
        RenameDeployList(list.kind, list.id, name);
    }
}

async function saveListAs(list)
{
    const copy = await SaveListAs(list);
    if (copy)
    {
        DeployPaneState().openIds.add(copy.id);
    }
    RequestDeployRedraw();
}

// A loadout keeps its own deploy mode as the one it deploys with next time.
function setMode(list, mode)
{
    UpdateDeploy(deploy => SetDeployMode(deploy, list.id, mode));
    SetListDeployMode(list.kind, list.id, mode);
}

function moveInOrder(list, step)
{
    const ids = CurrentDeploy().lists.map(entry => entry.id);
    const from = ids.indexOf(list.id);
    UpdateDeploy(deploy => MoveDeployed(deploy, from, from + step));
}

/** Moves the deployed list at `fromIndex` to `toIndex` in the deploy order (a dragged row). */
function moveToIndex(fromIndex, toIndex)
{
    UpdateDeploy(deploy => MoveDeployed(deploy, fromIndex, toIndex));
}

/** The pane's actions by id; list actions take the row, then their own arguments. */
export const DeployActions = Object.freeze({
    deployAndPlay: DeployAndPlay,
    reset: ResetDeploy,
    promote: () => PromoteDeployedLists(DeployPaneState().routeTable),
    setStrategy: strategy => UpdateDeploy(deploy => SetMergeStrategy(deploy, strategy)),
    toggle: onStudioList(ToggleDeploy),
    setMode: onStudioList(setMode),
    rename: onStudioList(renameList),
    save: onStudioList(list => SaveList(list, DeployPaneState().routeTable)),
    saveAs: onStudioList(saveListAs),
    exportJson: onStudioList(ExportList),
    removeEntry: onStudioList((list, entry) => RemoveDeployEntry(list.kind, list.id, entry)),
    move: onStudioList(moveInOrder),
    moveToIndex,
});
