// The deploy status pill (A4) and the fold button's dot (A7): what Studio's local server says
// about the deploy, as "Stock build" or "Local deploy: N lists (strategy)".
import topbar from '../config/topbar.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DeployStatus,
    OnDeployStatusChanged,
} from '../../deployStatus.js';
import {
    DeployPluralText,
    DeployText,
    Words,
} from '../../deployText.js';
import { RevealDeployPane } from '../../deployPaneRegistry.js';
import { DomEvent } from '../../kit/dom.js';
import { KitFrame } from '../kit/kitHost.js';

const { classes, ids } = topbar;
const FOLD_TIP_KEY = 'workspaceTopbar.fold.tip';

/** The pill's words for a deploy status. */
export function StatusText(status)
{
    if (status.unavailable)
    {
        return DeployText(Words.topbar.statusUnknown);
    }
    return status.active
        ? DeployPluralText(
            Words.topbar.statusDeployed,
            status.listCount,
            { strategy: status.mergeStrategy },
        )
        : DeployText(Words.topbar.statusStock);
}

/** Writes the deploy status on the pill and the fold button. */
export function SyncDeployPill()
{
    const frame = KitFrame();
    const status = DeployStatus();
    const text = StatusText(status);
    const pill = frame.querySelector(`#${ids.pill}`);
    const fold = frame.querySelector(`#${ids.fold}`);
    pill.classList.toggle(classes.on, status.active);
    pill.title = DeployText(Words.topbar.statusTip);
    frame.querySelector(`#${ids.pillText}`).textContent = text;
    fold.classList.toggle(classes.on, status.active);
    fold.title = StudioText(FOLD_TIP_KEY, { status: text });
}

/** The pill's words right now. */
export function CurrentStatusText()
{
    return StatusText(DeployStatus());
}

/** Keeps the pill current, and makes a click on it open Deploy & Lists. */
export function InstallDeployPill()
{
    const pill = KitFrame().querySelector(`#${ids.pill}`);
    pill.addEventListener(DomEvent.Click, RevealDeployPane);
    OnDeployStatusChanged(SyncDeployPill);
    SyncDeployPill();
}
