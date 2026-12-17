// Builds the open project's overlay and reports a failure. The Run target, Playtest Rebuild and
// Keep live changes all go through it, so a project never plays on the game's rules by accident.
import overlayRegistry from '../projects/overlay/overlay.json' with { type: 'json' };
import {
    DeleteProjectOverlay,
    GetProjectOverlay,
    PostProjectOverlay,
} from './projectOverlayClient.js';
import { SetPlayExtraQuery } from './playView.js';
import {
    DeployText,
    Words,
} from './deployText.js';
import { NotifyError } from './deployNotify.js';
import { StudioUi } from './studioState.js';

// The project whose overlay the server plays now; the game saves under its id.
let activeProjectId = null;

SetPlayExtraQuery(() => (activeProjectId
    ? { [overlayRegistry.words.saveNamespaceParam]: activeProjectId }
    : {}));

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
    activeProjectId = answer.ok
        ? StudioUi.projectSession.Id
        : activeProjectId;
    return answer.ok;
}

/**
 * Learns which project's overlay the server plays now, for the game's address. An overlay the
 * server found built from an older copy of the game is built again from the open project.
 */
export async function SyncProjectOverlay()
{
    const answer = await GetProjectOverlay();
    activeProjectId = answer.ok
        ? answer.data.active
        : null;
    const staleOverlayIsOpen = answer.ok
        && answer.data.stale
        && activeProjectId === StudioUi.projectSession.Id;
    if (staleOverlayIsOpen)
    {
        await BuildProjectOverlayForPlay();
    }
}

/** Switches the overlay off; true when the server answered or has no overlay route to answer. */
export async function ClearProjectOverlay()
{
    const answer = await DeleteProjectOverlay();
    activeProjectId = null;
    return answer.ok || answer.unavailable;
}
