// Where the Deploy & Lists pane reads Studio: the decks and loadouts, the local deploy, class and
// item names, the server's route table and the run target. Everything else gets plain data.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { LoadDeployConfig } from '../../deployClient.js';
import { CurrentDeploy } from '../../deployManifestStore.js';
import { EntryName, ListDeployLists, TargetPath } from '../../deployListsSource.js';
import { RunTargetLabel } from '../../deployRunTarget.js';
import { DeployStatus } from '../../deployStatus.js';
import { GalleryClasses, GalleryClassName } from '../../galleryClasses.js';
import {
    DeployClassNames,
    DeployModeChoices,
    DeployStrategyChoices,
} from './deployRowsModel.js';
import { DeployPaneState } from './deployState.js';

const { kinds, defaultModes, defaultStrategies } = deployConfig;

/** Every deck and loadout, loadouts first. */
export function AllDeployLists()
{
    return kinds.order.flatMap(kind => ListDeployLists(kind));
}

/** The inputs BuildDeployRows reads, from Studio's state and the pane's own. */
export function DeployRowInputs()
{
    const paneState = DeployPaneState();
    return {
        lists: AllDeployLists(),
        deploy: CurrentDeploy(),
        filter: paneState.filter,
        query: paneState.query,
        classNameOf: GalleryClassName,
        entryNameOf: EntryName,
    };
}

/** The class names a list can carry, for the Filter. */
export function DeployFilterClassNames()
{
    return DeployClassNames(GalleryClasses());
}

/** The deploy modes the route table offers, or the defaults while it loads. */
export function DeployModes()
{
    return DeployModeChoices(DeployPaneState().routeTable?.deployModes ?? defaultModes.ids);
}

/** The merge strategies the route table offers, or the defaults while it loads. */
export function DeployStrategies()
{
    const ids = DeployPaneState().routeTable?.mergeStrategies ?? defaultStrategies.ids;
    return DeployStrategyChoices(ids);
}

/** The repo file a kind's lists are promoted into, shown under an open row. */
export function DeployTargetPath(kind)
{
    return TargetPath(kind, DeployPaneState().routeTable);
}

/** The run target's word for the summary line. */
export function DeployRunTarget()
{
    return RunTargetLabel();
}

/** True when the local server cannot deploy. */
export function IsDeployUnavailable()
{
    return DeployStatus().unavailable;
}

/** Loads the server's route table once and keeps it in the pane's state. */
export async function LoadDeployRoutes()
{
    const table = await LoadDeployConfig();
    DeployPaneState().routeTable = table;
    return table;
}
