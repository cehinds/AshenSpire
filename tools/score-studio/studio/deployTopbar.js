// Builds the Visual-Studio-style controls in the topbar: the Run target menu in the middle, and
// Publish, the Git branch menu and the live deploy status pill at the right.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { GitBranchMenu } from './gitBranchMenu.js';
import { RunTargetMenu } from './runTargetMenu.js';
import { StatusPill } from './statusPill.js';
import { PublishButton } from './publishButton.js';
import { RefreshDeployStatus } from './deployStatus.js';
import { RevealDeployPane } from './deployPaneRegistry.js';

/** Fills the topbar and asks the server for the branch list and the deploy status. */
export function Wire()
{
    const centre = document.getElementById(topbarConfig.mountId);
    const right = document.getElementById(topbarConfig.rightMountId);
    if (!centre || !right)
    {
        return;
    }
    const branches = new GitBranchMenu();
    const run = new RunTargetMenu({
        onConfigure: RevealDeployPane,
        onBranchChanged: () => branches.Refresh(),
    });
    const pill = new StatusPill();
    const publish = new PublishButton();
    centre.append(run.Element);
    right.append(
        publish.Element,
        branches.Element,
        pill.Element,
    );
    branches.Refresh();
    RefreshDeployStatus();
}
