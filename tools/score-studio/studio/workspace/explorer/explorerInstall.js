// Starts the Solution Explorer: it fills U's body when the dock draws it and keeps the file list
// current as Studio's records change and files open in the Code view.
import explorer from '../config/explorer.json' with { type: 'json' };
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { OnCodeChange } from '../code/codeState.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { InstallExplorerTileDrops } from './explorerDnd.js';
import { DrawExplorerBody, PaintExplorerList } from './explorerView.js';

const { panes } = explorer;
const REDRAWING_EVENTS = [StudioEventNames.content, StudioEventNames.history];
let installed = false;

function onPaneBodyDrawn(body, id)
{
    if (id === panes.explorer)
    {
        DrawExplorerBody(body);
    }
}

/** Installs the explorer on the dock's hook and Studio's events; later calls do nothing. */
export function InstallExplorer()
{
    if (installed)
    {
        return;
    }
    installed = true;
    OnPanelsHook(PanelsHooks.paneBodyDrawn, onPaneBodyDrawn);
    InstallExplorerTileDrops();
    OnCodeChange(PaintExplorerList);
    REDRAWING_EVENTS.forEach((name) => OnStudioEvent(name, PaintExplorerList));
}
