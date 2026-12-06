// The words of the debugger's panes, by pane area (breakpoints, watch, replays).
import { StudioText } from '../../studioText.js';

const TEXT_ROOT = 'workspaceWatch';

/** The word at workspaceWatch.<area>.<key>, with its {tokens} filled. */
export function PaneWords(area, key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${area}.${key}`, tokens);
}

/** The words of the Replays pane and its steps. */
export function ReplayWords(key, tokens)
{
    return PaneWords('replays', key, tokens);
}
