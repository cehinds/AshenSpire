// The workspace page's boot: knows whether the page is the workspace and marks its frame ready.
// Panels, the top bar and the other areas start here as the build waves land.
import workspace from './config/workspace.json' with { type: 'json' };
import { RefreshDesk } from './desk/desk.js';
import { InstallCode } from './code/codeInstall.js';
import { InstallDebug } from './debug/debugInstall.js';
import { InstallExplorer } from './explorer/explorerInstall.js';
import { InstallCardWordingSync } from '../cardWordingSync.js';
import { InstallCardPreview } from './cardPreview/cardPreviewFollow.js';
import { InstallCardTextBoxSync } from '../cardTextBoxSync.js';
import { InstallFooterMarksSync } from '../footerMarksSync.js';
import { InstallCardViewsSync } from '../cardViewsSync.js';
import { InstallFaceSelection } from '../faceSelection.js';
import { InstallTextSelection } from '../textSelection.js';
import { InstallFaceHandles } from '../faceHandles.js';
import { InstallFaceMoveable } from '../faceMoveable.js';
import { InstallContentUndo } from '../contentUndo.js';
import { InstallFaceContextMenu } from '../faceContextMenu.js';
import { InstallLayersHost } from './layers/layersHost.js';
import { InstallFaceSelecto } from '../faceSelecto.js';
import { OpenFaceSection } from '../partPanel.js';
import { InstallLiveConfigSync } from '../playDebug/liveConfigSync.js';
import { InstallLiveConfigEdit } from '../playDebug/liveConfigEditInstall.js';
import { InstallHandTuneControls } from '../playDebug/handTuneControls.js';
import { InstallLaunchRefused } from '../playDebug/launchRefused.js';
import { InstallNavigation } from './nav/navActions.js';
import { LinkGalleryFilter } from './gallery/galleryFilterLink.js';
import { InstallRowB, RestoreRowBSearch } from './gallery/rowB.js';
import { RestoreInspectedKind } from './inspector/inspectorInstall.js';
import { InstallArtWorkspacePanes } from './inspector/artWorkspacePanes.js';
import { InstallHosted } from './hosted/hostedInstall.js';
import { InstallOutputCollector } from './hosted/outputCollector.js';
import { InstallImageGate, UrlFor } from '../imageGate.js';
import { SetAssetUrlGuard } from '../../engineAdapter.js';
import { InstallNetworkMeter } from './hosted/networkMeter.js';
import { RegisterStudioWorker } from '../../swClient.js';
import { InstallWorkspaceKeys } from './keys/keysInstall.js';
import { ApplyComponents } from './kit/components.js';
import { InstallNotWiredFeedback } from './kit/notWired.js';
import { InstallTooltip } from './kit/tooltip.js';
import { InstallPanelsInteraction } from './panels/panelsInteraction.js';
import { InitPanels, RedrawPanels } from './panels/panelsRender.js';
import { InstallPanelsSections } from './panels/panelsSections.js';
import { InstallPhoneLayout } from './responsive/phoneLayout.js';
import { InstallStatusBar } from './status/statusBar.js';
import { InstallViewScale } from './status/viewScale.js';
import { InstallEnvBanner } from './settings/envBanner.js';
import { InstallTopbar } from './topbar/topbar.js';
import { InstallToolbars } from './toolbars/toolbarsInstall.js';

// Output collects from the first moment this module loads, before the frame is built.
if (typeof document !== 'undefined')
{
    InstallOutputCollector();
    InstallImageGate();
    SetAssetUrlGuard(UrlFor);
    InstallNetworkMeter();
    RegisterStudioWorker();
}

function frameElement()
{
    if (typeof document === 'undefined')
    {
        return null;
    }
    return document.getElementById(workspace.frameId);
}

/** True when the page has the workspace frame; the old dock and grids stay off then. */
export function IsWorkspaceOn()
{
    return frameElement() !== null;
}

/** Sets the workspace up: the kit's CSS, then the dock; other regions keep the page markup. */
export function InitWorkspace()
{
    if (!IsWorkspaceOn())
    {
        return false;
    }
    InstallEnvBanner();
    ApplyComponents();
    InstallTooltip();
    InstallNotWiredFeedback();
    InitPanels();
    InstallPanelsSections();
    InstallPanelsInteraction();
    InstallArtWorkspacePanes();
    InstallHosted();
    InstallExplorer();
    InstallCardWordingSync();
    InstallCardPreview();
    InstallCardTextBoxSync();
    InstallFooterMarksSync();
    InstallCardViewsSync();
    InstallFaceSelection(OpenFaceSection);
    InstallTextSelection();
    InstallFaceHandles();
    InstallFaceMoveable();
    InstallContentUndo();
    InstallFaceContextMenu();
    InstallLayersHost();
    InstallFaceSelecto();
    InstallLiveConfigSync();
    InstallLiveConfigEdit();
    InstallHandTuneControls();
    InstallLaunchRefused();
    InstallCode();
    InstallNavigation();
    RedrawPanels();
    LinkGalleryFilter();
    InstallRowB();
    InstallToolbars();
    InstallStatusBar();
    InstallViewScale();
    InstallPhoneLayout();
    InstallTopbar();
    InstallWorkspaceKeys();
    InstallDebug();
    return true;
}

/** Puts what Studio restored on load (the card search, the open item) into the workspace. */
export function RestoreWorkspaceView()
{
    if (IsWorkspaceOn())
    {
        RestoreRowBSearch();
        RestoreInspectedKind();
    }
}

/** Marks the frame ready once Studio's boot has loaded the content. */
export function MarkWorkspaceReady()
{
    const frame = frameElement();
    if (!frame)
    {
        return false;
    }
    // Project-specific favorites need the active session and the fully loaded Gallery.
    RefreshDesk();
    frame.setAttribute(workspace.readyAttribute, workspace.readyValue);
    return true;
}
