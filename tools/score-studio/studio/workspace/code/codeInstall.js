// Starts the Code view: it fills K's body when the dock draws it, follows Studio's selection and
// draws again when a file opens or closes or Studio's content changes.
import explorer from '../config/explorerConfig.js';
import { state } from '../../studioState.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { OnGallerySelected } from '../gallery/galleryRedraw.js';
import { OnInspectorChange } from '../inspector/inspectorState.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { CaptureItemBaselines } from './codeItemApply.js';
import { FollowSelection } from './codeFollow.js';
import { FollowModes, InstallFollowMenu, OnFollowModeChange } from './codeFollowMode.js';
import { OnCodeChange, OnDraftChange, OpenTabs } from './codeState.js';
import { InstallCodeUnloadGuard } from './codeUnload.js';
import {
    CodeHasEdits,
    DrawCodeBody,
    IsCodeShown,
    PaintCode,
    ShowDraftInCode,
} from './codeView.js';

const { panes } = explorer;
const REDRAWING_EVENTS = [StudioEventNames.content, StudioEventNames.history];
let installed = false;
let selectionPending = false;

function onPaneBodyDrawn(body, id)
{
    if (id !== panes.code)
    {
        return;
    }
    // A selection made while Code was hidden is followed now; with no tab open, always.
    FollowSelection(!OpenTabs().length);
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

// The gallery announces a selection before the Inspector switches to it, so the follow waits
// until the whole selection has run.
function followWhenSettled()
{
    if (selectionPending)
    {
        return;
    }
    selectionPending = true;
    queueMicrotask(() =>
    {
        selectionPending = false;
        if (IsCodeShown())
        {
            FollowSelection();
        }
    });
}

function onFollowModeChanged(mode)
{
    if (mode !== FollowModes.off && IsCodeShown())
    {
        FollowSelection(true);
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
    CaptureItemBaselines(state.items);
    InstallFollowMenu();
    OnPanelsHook(PanelsHooks.paneBodyDrawn, onPaneBodyDrawn);
    OnCodeChange(PaintCode);
    OnDraftChange(ShowDraftInCode);
    InstallCodeUnloadGuard();
    OnGallerySelected(followWhenSettled);
    OnInspectorChange(followWhenSettled);
    OnFollowModeChange(onFollowModeChanged);
    REDRAWING_EVENTS.forEach((name) => OnStudioEvent(name, onStudioChanged));
}
