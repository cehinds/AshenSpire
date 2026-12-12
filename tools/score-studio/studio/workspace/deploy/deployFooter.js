// The Deploy & Lists pane as a whole: the body (tools, rows, summary footer; the mockup's
// renderFBody and renderHBody), its redraw, and the install that fills pane F as the dock draws.
import { ObserveLayout } from '../../kit/coalescedRender.js';
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { OnDeployManifestChanged } from '../../deployManifestStore.js';
import { SetPaneRevealer } from '../../deployPaneRegistry.js';
import { OnLoadoutListsChanged } from '../../deployListsSource.js';
import { OnRunTargetChanged } from '../../deployRunTarget.js';
import { OnDeployStatusChanged } from '../../deployStatus.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { El } from '../kit/el.js';
import { IsWorkspaceOn } from '../kit/kitHost.js';
import { PanelsHooks, OnPanelsHook } from '../panels/panelsHooks.js';
import { RevealDeployPaneWindow } from './deployReveal.js';
import {
    BuildDeployRows,
    DeploySummaryText,
    EmptyListText,
    SyncFilterClasses,
} from './deployRowsModel.js';
import { MakeDeployListReorderable, RenderDeployList } from './deployRows.js';
import {
    DeployFilterClassNames,
    DeployModes,
    DeployRowInputs,
    DeployRunTarget,
    DeployTargetPath,
    LoadDeployRoutes,
} from './deployStudioSource.js';
import {
    DeployPaneState,
    RequestDeployRedraw,
    SetDeployDraw,
} from './deployState.js';
import {
    RenderDeployHead,
    RenderDeployTools,
    SyncDeployHead,
    SyncFilterCount,
} from './deployTools.js';
import { DomTag } from '../../kit/dom.js';

const { classes, ids, paneId } = deployConfig;
let installed = false;

function drawRows(listElement, summaryElement)
{
    SyncFilterClasses(DeployPaneState().filter, DeployFilterClassNames());
    const inputs = DeployRowInputs();
    const rows = BuildDeployRows(inputs);
    RenderDeployList(listElement, rows, {
        modes: DeployModes(),
        query: inputs.query,
        targetPath: DeployTargetPath,
        emptyText: EmptyListText({
            listCount: inputs.lists.length,
            deployCount: inputs.deploy.lists.length,
            filter: inputs.filter,
        }),
    });
    summaryElement.textContent = DeploySummaryText({
        count: inputs.deploy.lists.length,
        strategy: inputs.deploy.mergeStrategy,
        targetLabel: DeployRunTarget(),
    });
}

// Redraws the drawn pane in place: rows, summary line, Filter badge and the header button.
function drawDeployPane()
{
    const listElement = document.getElementById(ids.list);
    const summaryElement = document.querySelector(`.${classes.summary}`);
    if (!listElement || !summaryElement)
    {
        return;
    }
    drawRows(listElement, summaryElement);
    SyncFilterCount();
    SyncDeployHead();
}

// A narrow pane hides each row's class and count text (CSS), so the name keeps its width.
function keepNarrowClass(list)
{
    ObserveLayout(list, () =>
    {
        list.classList.toggle(
            deployConfig.narrow.class,
            list.clientWidth < deployConfig.narrow.belowPx,
        );
    });
}

function buildList()
{
    const list = El(DomTag.Div, classes.listNode);
    list.id = ids.list;
    MakeDeployListReorderable(list, () => DeployRowInputs().deploy.lists.map(entry => entry.id));
    keepNarrowClass(list);
    return list;
}

/** Fills pane F's body: the tools row, the list and the footer with the summary line. */
export function RenderDeployBody(body)
{
    const tools = El(DomTag.Div, classes.tools);
    RenderDeployTools(tools);
    const list = buildList();
    const summary = El(DomTag.Div, classes.summary);
    const footer = El(DomTag.Div, classes.footer);
    footer.append(summary);
    body.append(tools, list, footer);
    drawRows(list, summary);
    RequestDeployRedraw();
}

function installHooks()
{
    OnPanelsHook(PanelsHooks.paneBodyDrawn, (body, id) =>
    {
        if (id === paneId)
        {
            RenderDeployBody(body);
        }
    });
    OnPanelsHook(PanelsHooks.nodeDrawn, (node, id, head) =>
    {
        const custom = head?.querySelector(deployConfig.headCustomSelector);
        if (id === paneId && custom)
        {
            RenderDeployHead(custom);
        }
    });
}

function installListeners()
{
    OnDeployManifestChanged(RequestDeployRedraw);
    OnDeployStatusChanged(RequestDeployRedraw);
    OnLoadoutListsChanged(RequestDeployRedraw);
    OnRunTargetChanged(RequestDeployRedraw);
    OnStudioEvent(StudioEventNames.content, RequestDeployRedraw);
}

/** Starts the pane: fills F when the dock draws it and keeps it in step with Studio. */
export function InstallDeployWorkspace()
{
    if (installed)
    {
        return;
    }
    installed = true;
    SetDeployDraw(drawDeployPane);
    installHooks();
    installListeners();
    SetPaneRevealer(RevealDeployPaneWindow);
    LoadDeployRoutes().then(RequestDeployRedraw);
}

/** Boot wiring (studioModules.json wiredByBoot): starts the pane on the workspace page only. */
export function Wire()
{
    if (IsWorkspaceOn())
    {
        InstallDeployWorkspace();
    }
}
