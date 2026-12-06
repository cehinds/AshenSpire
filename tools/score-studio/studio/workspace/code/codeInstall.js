// Starts the Code view: it fills K's body when the dock draws it, follows Studio's selection and
// draws again when a file opens or closes or Studio's content changes.
import explorer from '../config/explorerConfig.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { FollowSelection } from './codeFollow.js';
import { InstallFollowMenu, OnFollowModeChange } from './codeFollowMode.js';
import { OnCodeChange, OpenTabs } from './codeState.js';
import { InstallCodeUnloadGuard } from './codeUnload.js';
import {
    CodeHasEdits,
    DrawCodeBody,
    IsCodeShown,
    PaintCode,
} from './codeView.js';

const { panes } = explorer;
const REDRAWING_EVENTS = [StudioEventNames.content, StudioEventNames.history];
let installed = false;

function onPaneBodyDrawn(body, id)
{
    if (id !== panes.code)
    {
        return;
    }
    if (!OpenTabs().length)
    {
        FollowSelection(true);
    }
    DrawCodeBody(body);
}

function onStudioChanged()
{
    if (!IsCodeShown())
    {
        return;
    }
    FollowSelection();
    if (!CodeHasEdits())
    {
        PaintCode();
    }
}

/** Installs the Code view on the dock's hook and Studio's events; later calls do nothing. */
export function InstallCode()
{
    if (installed)
    {
        return;
    }
    installed = true;
    InstallFollowMenu();
    OnPanelsHook(PanelsHooks.paneBodyDrawn, onPaneBodyDrawn);
    OnCodeChange(PaintCode);
    InstallCodeUnloadGuard();
    REDRAWING_EVENTS.forEach((name) => OnStudioEvent(name, onStudioChanged));
}
