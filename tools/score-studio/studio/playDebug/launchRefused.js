// Shows the reason when the game cannot open a quick fight, in place of the game's crash screen.
import { StudioText } from '../../studioText.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import { LaunchMessages, RegisterPlayDebugHandlers } from './playDebugChannel.js';

const TEXT_ROOT = 'workspaceHosted.play.refused';

/** The message words for a refusal reason. */
export function LaunchRefusedText(reason)
{
    return StudioText(`${TEXT_ROOT}.${reason}`);
}

function onRefused(payload)
{
    WorkspaceToast(LaunchRefusedText(payload?.reason), null);
}

/** Starts listening for refusals; later calls do nothing more. */
export function InstallLaunchRefused()
{
    RegisterPlayDebugHandlers({ [LaunchMessages.toStudio.refused]: onRefused });
}
