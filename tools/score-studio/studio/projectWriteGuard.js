// One answer to "may this edit write the game's own files?": only the default project may.
import { StudioUi } from './studioState.js';
import { StudioText } from '../studioText.js';
import guardConfig from './projectWriteGuard.json' with { type: 'json' };

const REFUSED_TEXT_KEY = guardConfig.refusedTextKey;

/** True when no project is open yet or the open one is the default (the game itself). */
export function GameWritesAllowed()
{
    const session = StudioUi.projectSession;
    return !session || session.IsDefault();
}

/** The words that say a non-default project keeps its edits in the project. */
export function GameWriteRefusedText()
{
    return StudioText(REFUSED_TEXT_KEY);
}
