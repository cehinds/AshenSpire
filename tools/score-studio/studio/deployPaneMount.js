// Builds the Deploy & Lists pane and wires the gallery's Deploy and Edit-loadout tile actions;
// the workspace's Deploy window shows it and registers the revealer.
import paneConfig from './deployPane.json' with { type: 'json' };
import manifestConfig from './deployManifest.json' with { type: 'json' };
import { DeployPane } from './deployPane.js';
import { RevealDeployPane } from './deployPaneRegistry.js';
import { FindDeployList } from './deployListsSource.js';
import { ToggleDeploy } from './deployPaneActions.js';
import { SetTileActionHandler } from './kit/tileActions.js';

function toggleFromTiles(payload)
{
    const ids = payload.ids?.length
        ? payload.ids
        : [payload.id];
    ids
        .map(id => FindDeployList(payload.kind, id))
        .filter(Boolean)
        .forEach(ToggleDeploy);
}

/** Builds the pane and returns the handle kept. */
export function InitDeployPane()
{
    const pane = new DeployPane();
    SetTileActionHandler(paneConfig.tileActionName, toggleFromTiles);
    SetTileActionHandler(paneConfig.editLoadoutActionName, ({ id }) =>
    {
        RevealDeployPane();
        pane.RevealRow(manifestConfig.kinds.loadout.id, id);
    });
    return {
        pane,
        refresh: () => pane.Refresh(),
    };
}
