// One answer to "may this edit write the game's own files?": only the default project may.
import { StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import { Toast } from './toast.js';

const REFUSED_TEXT_KEY = 'projects.toast.gameWriteRefused';

/** True when no project is open yet or the open one is the default (the game itself). */
export function GameWritesAllowed()
{
    const session = StudioUi.projectSession;
    return !session || session.IsDefault();
}

/** Tells the user a non-default project never writes the game's files; always returns false. */
export function RefuseGameWrite()
{
    Toast(StudioText(REFUSED_TEXT_KEY));
    return false;
}
