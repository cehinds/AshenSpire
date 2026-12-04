// The workspace top bar, row A: Run, Publish, the branch, the deploy pill and the button that
// holds them when the bar is narrow. The menu bar on its left is menus/menubar.js.
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RevealDeployPane } from '../../deployPaneRegistry.js';
import { KitFrame } from '../kit/kitHost.js';
import { CloseMenu } from '../kit/menu.js';
import { InstallMenubar } from '../menus/menubar.js';
import {
    BranchMenuItems,
    InstallBranchControl,
} from './branchMenu.js';
import {
    CurrentStatusText,
    InstallDeployPill,
} from './deployPill.js';
import {
    InstallPublishControl,
    PublishMenuItems,
} from './publishMenu.js';
import {
    InstallRunControl,
    RunChosenTarget,
    RunLabelText,
    RunMenuItems,
} from './runMenu.js';
import { BindStateMenu } from './stateMenu.js';
import { InstallTopbarFit } from './topbarFit.js';

const { glyphs, ids } = topbar;
const TEXT_ROOT = 'workspaceTopbar.fold';
const RUN_TEXT_ROOT = 'workspaceTopbar.run';
const SEPARATOR = '-';

/** What the fold button opens: Run, the run menu, the branch menu, Publish and the status. */
export function FoldMenuItems()
{
    return [
        {
            icon: glyphs.run,
            label: StudioText(`${RUN_TEXT_ROOT}.foldRun`, { target: RunLabelText() }),
            tip: StudioText(`${RUN_TEXT_ROOT}.foldRunTip`),
            run: RunChosenTarget,
        },
        SEPARATOR,
        ...RunMenuItems(),
        SEPARATOR,
        ...BranchMenuItems(),
        SEPARATOR,
        ...PublishMenuItems(),
        SEPARATOR,
        { head: StudioText(`${TEXT_ROOT}.statusHead`, { status: CurrentStatusText() }) },
        {
            label: StudioText(`${TEXT_ROOT}.openDeploy`),
            run: RevealDeployPane,
        },
    ];
}

/** Wires the menu bar and every control of row A and starts its fit; resolves when read. */
export function InstallTopbar()
{
    InstallRunControl();
    InstallPublishControl();
    InstallDeployPill();
    BindStateMenu(KitFrame().querySelector(`#${ids.fold}`), FoldMenuItems, true);
    InstallMenubar();
    InstallTopbarFit(CloseMenu);
    return InstallBranchControl();
}
