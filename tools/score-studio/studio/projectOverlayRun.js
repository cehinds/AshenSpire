// Builds the open project's overlay and reports a failure; the Run target, Playtest Rebuild and
// Keep live changes all go through it, so a project never plays on the game's own rules by accident.
import {
    DeleteProjectOverlay,
    PostProjectOverlay,
} from './projectOverlayClient.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import { NotifyError } from './deployNotify.js';

/** Posts the project's rules to the overlay route; true when the overlay is on. */
export async function BuildProjectOverlayForPlay()
{
    const answer = await PostProjectOverlay();
    if (!answer.ok)
    {
        NotifyError(DeployText(
            Words.topbar.toasts.overlayFailed,
            { error: answer.error },
        ));
    }
    return answer.ok;
}

/** Switches the overlay off; true when the server answered or has no overlay route to answer. */
export async function ClearProjectOverlay()
{
    const answer = await DeleteProjectOverlay();
    return answer.ok || answer.unavailable;
}
