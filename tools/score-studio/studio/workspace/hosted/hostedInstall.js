// Starts the hosted panes: Playtest, Terminal, Git, History and the Studio tool panes draw into
// their bodies and head slots when the dock draws them, and give their elements back when the pane
// closes. Studio's dialogs leave the hidden legacy container so they can show.
import hosted from '../config/hosted.json' with { type: 'json' };
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { SetStatusActions } from '../status/statusBar.js';
import { DrawGitBody, DrawGitTools } from './gitPane.js';
import { DrawHistoryBody } from './historyPane.js';
import { DrawLabelsBody } from '../debug/labels/labelsPane.js';
import { DrawSpriteStudioPane } from '../sprites/spriteStudioPane.js';
import { DrawBackdropStudioPane } from '../backdrops/backdropStudioPane.js';
import { DrawDesignStudioPane } from '../inspector/designStudioSurface.js';
import designCfg from '../config/designStudio.json' with { type: 'json' };
import { MoveDialogsToBody } from './hostedDialogs.js';
import {
    ParkHosted,
    PlaceParked,
    ReleaseDetached,
    RunPendingStarts,
} from './hostElement.js';
import { DrawCausesBody } from './causesPane.js';
import { DrawPlayBody, DrawPlayTools } from './playPane.js';
import { InstallOutputBadge } from './outputBadge.js';
import {
    DrawOutputBody,
    DrawOutputTools,
    InstallOutputPane,
} from './outputPane.js';
import { RevealPane } from './revealPane.js';
import {
    DrawTerminalBody,
    DrawTerminalTools,
    InstallTerminalListeners,
    ShowErrorsTab,
} from './terminalPane.js';
import { DrawToolPane, IsToolShownElsewhere, ToolPaneOfTabButton } from './toolPanes.js';
import { InstallToastLog } from './toastLog.js';
import { InstallPlayDebug } from '../../playDebug/playDebugChannel.js';
import { InstallPlayInspect } from '../../playDebug/playDebugInspectInstall.js';
import { InstallPlaySelection } from '../../playDebug/playSelection.js';
import { AskAboutLiveChanges } from '../../playDebug/liveEditActions.js';
import { InstallBossPhases } from '../../playDebug/bossPhases.js';
import { InstallLiveEdits } from '../../playDebug/liveEditState.js';
import { InstallActions } from '../../playDebug/playActionsFlow.js';
import { InstallDropOverlay } from '../../playDebug/playDropOverlay.js';
import { InstallLiveMarks } from '../../playDebug/liveEditMarks.js';
import { RequestOpenSandboxBar } from '../../playDebug/playSandboxScenarioModel.js';
import { SetPlayReloadGuard } from '../../playView.js';
import {
    DrawDebugPane,
    InstallPlayWatch,
    IsDebugPane,
} from '../../playDebug/playDebugPanes.js';
import { DomEvent } from '../../kit/dom.js';

const {
    selectors,
    play,
    terminal,
    git,
    history,
    output,
    causes,
    labels,
    sprites,
    backdrops } = hosted;
let installed = false;

const BodyDrawers = new Map([
    [play.pane, DrawPlayBody],
    [terminal.pane, DrawTerminalBody],
    [output.pane, DrawOutputBody],
    [git.pane, DrawGitBody],
    [history.pane, DrawHistoryBody],
    [causes.pane, DrawCausesBody],
    [labels.pane, DrawLabelsBody],
    [sprites.pane, DrawSpriteStudioPane],
    [backdrops.pane, DrawBackdropStudioPane],
    [designCfg.paneId, DrawDesignStudioPane],
]);
const ToolDrawers = new Map([
    [play.pane, DrawPlayTools],
    [terminal.pane, DrawTerminalTools],
    [output.pane, DrawOutputTools],
    [git.pane, DrawGitTools],
]);

function onPaneBodyDrawn(body, id)
{
    if (IsDebugPane(id))
    {
        DrawDebugPane(body, id);
        return;
    }
    const draw = BodyDrawers.get(id);
    if (draw)
    {
        draw(body);
        return;
    }
    DrawToolPane(body, id);
}

function onNodeDrawn(node, id, head)
{
    const custom = head?.querySelector(selectors.custom);
    const draw = ToolDrawers.get(id);
    if (custom && draw)
    {
        draw(custom);
    }
}

function onPanelsDrawn()
{
    PlaceParked();
    ReleaseDetached();
    RunPendingStarts();
}

function openErrors()
{
    ShowErrorsTab();
    RevealPane(terminal.pane);
}

function openGit()
{
    RevealPane(git.pane);
}

// Studio code opens a tool by pressing its hidden tab button; the workspace shows its pane.
function onTabButtonPress(event)
{
    const button = event.target.closest?.(selectors.tabButton);
    const pane = ToolPaneOfTabButton(button);
    if (button?.dataset?.tab === play.sandboxTab)
    {
        RequestOpenSandboxBar();
    }
    // A tool an Inspector view already shows is not taken from it.
    if (pane && !IsToolShownElsewhere(pane))
    {
        RevealPane(pane);
    }
}

/** Installs the hosted panes on the dock's hooks. Safe to call once; later calls do nothing. */
export function InstallHosted()
{
    if (installed)
    {
        return;
    }
    installed = true;
    MoveDialogsToBody();
    InstallToastLog();
    InstallTerminalListeners();
    InstallOutputPane();
    InstallOutputBadge();
    InstallPlayDebug();
    InstallPlayInspect();
    InstallPlaySelection();
    InstallLiveEdits();
    InstallBossPhases();
    InstallActions();
    InstallDropOverlay();
    InstallLiveMarks();
    SetPlayReloadGuard(AskAboutLiveChanges);
    InstallPlayWatch();
    document.addEventListener(DomEvent.Click, onTabButtonPress, true);
    OnPanelsHook(PanelsHooks.paneBodyDrawn, onPaneBodyDrawn);
    OnPanelsHook(PanelsHooks.nodeDrawn, onNodeDrawn);
    OnPanelsHook(PanelsHooks.beforeDraw, ParkHosted);
    OnPanelsHook(PanelsHooks.panelsDrawn, onPanelsDrawn);
    SetStatusActions({
        openErrors,
        openGit,
    });
}
