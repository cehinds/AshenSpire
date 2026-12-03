// Puts the Deploy & Lists pane on the page: inside the dock kit (a 50% split under Properties by
// default), revealable from the topbar, and wired to the gallery's Deploy tile action.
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

/** Builds the pane inside the dock kit and returns the handle the Studio keeps. */
export function InitDeployPane()
{
    const pane = new DeployPane();
    const dock = new DockablePane({
        id: paneConfig.paneId,
        text: ResolveWords(Words.dock),
        content: pane.Element,
        splitColumn,
        onModeChange: () => pane.Refresh(),
    });
    dock.Mount();
    SetPaneRevealer(() =>
    {
        dock.Reveal();
        pane.FocusFirstControl();
    });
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
