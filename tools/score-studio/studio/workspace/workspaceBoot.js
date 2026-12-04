// The workspace page's boot: knows whether the page is the workspace and marks its frame ready.
// Panels, the top bar and the other areas start here as the build waves land.
import workspace from './config/workspace.json' with { type: 'json' };

function frameElement()
{
    if (typeof document === 'undefined')
    {
        return null;
    }
    return document.getElementById(workspace.frameId);
}

/** True when the page has the workspace frame; the old dock and grids stay off then. */
export function IsWorkspaceOn()
{
    return frameElement() !== null;
}

/** Sets the workspace up; the mockup's empty regions stay as the page markup has them. */
export function InitWorkspace()
{
    return IsWorkspaceOn();
}

/** Marks the frame ready once Studio's boot has loaded the content. */
export function MarkWorkspaceReady()
{
    const frame = frameElement();
    if (!frame)
    {
        return false;
    }
    frame.setAttribute(workspace.readyAttribute, workspace.readyValue);
    return true;
}
