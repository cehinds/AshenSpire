// Builds the Visual-Studio-style controls in the topbar, after the quick bar: the Git branch
// menu, the Run target menu and the live deploy status pill.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { GitBranchMenu } from './gitBranchMenu.js';
import { RunTargetMenu } from './runTargetMenu.js';
import { StatusPill } from './statusPill.js';
import { RefreshDeployStatus } from './deployStatus.js';
import { RevealDeployPane } from './deployPaneRegistry.js';

/** Fills the deploy bar and asks the server for the branch list and the deploy status. */
export function Wire()
{
    const mount = document.getElementById(topbarConfig.mountId);
    if (!mount)
    {
        return;
    }
    const branches = new GitBranchMenu();
    const run = new RunTargetMenu({ onConfigure: RevealDeployPane });
    const pill = new StatusPill();
    mount.append(
        branches.Element,
        run.Element,
        pill.Element,
    );
    branches.Refresh();
    RefreshDeployStatus();
}
