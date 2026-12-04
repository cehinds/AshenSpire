// Puts the Deploy & Lists pane in the dock workspace or the dock kit, revealable from the topbar,
// and wired to the gallery's Deploy tile action.
import paneConfig from './deployPane.json' with { type: 'json' };
import manifestConfig from './deployManifest.json' with { type: 'json' };
import { DeployPane } from './deployPane.js';
import {
    ResolveWords,
    Words,
} from './deployText.js';
import { SetPaneRevealer } from './deployPaneRegistry.js';
import { FindDeployList } from './deployListsSource.js';
import { ToggleDeploy } from './deployPaneActions.js';
import { DockablePane } from './kit/dockablePane.js';
import { SetTileActionHandler } from './kit/tileActions.js';
import { DeployPlacement } from './deployPlacement.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';

function splitColumn()
{
    for (const selector of paneConfig.splitColumnSelectors)
    {
        const found = document.querySelector(selector);
        if (found)
        {
            return found;
        }
    }
    return null;
}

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

/** Builds the pane inside the dock workspace or the dock kit and returns the handle kept. */
export function InitDeployPane()
{
    const pane = new DeployPane();
    const dock = new DeployPlacement(
        pane,
        () => new DockablePane({
            id: paneConfig.paneId,
            text: ResolveWords(Words.dock),
            content: pane.Element,
            splitColumn,
            onModeChange: () => pane.Refresh(),
        }),
    );
    if (!IsWorkspaceOn())
    {
        SetPaneRevealer(() =>
        {
            dock.Reveal();
            pane.FocusFirstControl();
        });
    }
    SetTileActionHandler(paneConfig.tileActionName, toggleFromTiles);
    SetTileActionHandler(paneConfig.editLoadoutActionName, ({ id }) =>
    {
        dock.Reveal();
        pane.RevealRow(manifestConfig.kinds.loadout.id, id);
    });
    return {
        pane,
        dock,
        refresh: () => pane.Refresh(),
    };
}
