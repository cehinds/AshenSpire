// Starts the Solution Explorer: it fills U's body when the dock draws it and keeps the file list
// current as Studio's records change and files open in the Code view.
import explorer from '../config/explorerConfig.js';
import actions from '../config/explorerActions.json' with { type: 'json' };
import { EmitStudioEvent, OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { OnCodeChange, OnDraftChange } from '../code/codeState.js';
import { OnDeployChange } from '../deploy/deployState.js';
import { OnGallerySelected } from '../gallery/galleryRedraw.js';
import { KeepSourceText } from '../nav/sourceFiles.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { InstallExplorerTileDrops } from './explorerDnd.js';
import { NoteSelectedKind } from './explorerSource.js';
import { DrawExplorerBody, PaintExplorerIfStale, PaintExplorerList } from './explorerView.js';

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

function onGameContentSync(event)
{
    const files = event?.detail?.files || [];
    for (const file of files)
    {
        if (file?.path && typeof file.text === typeof '')
        {
            KeepSourceText(file.path, file.text, {
                baseline: file.baseline,
                savedToDisk: Boolean(file.savedToDisk),
                changed: Boolean(file.dirty),
            });
        }
    }
    EmitStudioEvent(StudioEventNames.content);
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
    OnPanelsHook(PanelsHooks.flyoutApplied, PaintExplorerIfStale);
    InstallExplorerTileDrops();
    const repaint = CreateCoalescedRender(PaintExplorerList).Request;
    OnCodeChange(repaint);
    OnDraftChange(repaint);
    OnGallerySelected((kind) =>
    {
        NoteSelectedKind(kind);
        repaint();
    });
    OnDeployChange(repaint);
    window.addEventListener(actions.events.gameContentSync, onGameContentSync);
    REDRAWING_EVENTS.forEach((name) => OnStudioEvent(name, repaint));
}
