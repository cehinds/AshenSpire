// The Publish control (A8): a menu of the branches Studio's Publish dialog can send a pull
// request to (publish.json), with Manage branches. Picking one opens that dialog; the branch
// picker and PR options Studio has no source for are left out, View pull requests is not wired.
import topbar from '../config/topbar.json' with { type: 'json' };
import publishConfig from '../../publish.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DeployText,
    Words,
} from '../../deployText.js';
import { OpenPublish } from '../../deployNavigation.js';
import { CurrentBranch } from '../../git/branchState.js';
import { KitFrame } from '../kit/kitHost.js';
import {
    ManageBranches,
    ShortBranchName,
} from './branchMenu.js';
import { BindStateMenu } from './stateMenu.js';

const { glyphs, ids } = topbar;
const TEXT_ROOT = 'workspaceTopbar.publish';

function publishWords(name, tokens)
{
    return StudioText(`${TEXT_ROOT}.${name}`, tokens);
}

function targetRows()
{
    return publishConfig.allowedTargets.map((target) => ({
        icon: glyphs.publish,
        label: target,
        tip: publishWords('targetTip', { target }),
        run: OpenPublish,
    }));
}

/** The Publish menu rows. */
export function PublishMenuItems()
{
    const branch = ShortBranchName(CurrentBranch());
    return [
        { head: publishWords('toHead', { branch }) },
        ...targetRows(),
        '-',
        {
            icon: glyphs.pulls,
            label: publishWords('pulls'),
        },
        {
            icon: glyphs.manage,
            label: publishWords('branches'),
            run: ManageBranches,
        },
    ];
}

/** Binds the Publish button to its menu and words it from Studio's. */
export function InstallPublishControl()
{
    const frame = KitFrame();
    const button = frame.querySelector(`#${ids.publish}`);
    frame.querySelector(`#${ids.publishText}`).textContent = publishWords('label');
    button.title = DeployText(Words.topbar.publishTip);
    BindStateMenu(button, PublishMenuItems, true);
}
