// The title entries the game's own features hide: the game file the build compiled, read once.
import { gameProfileAuthors } from '../../content/generated/gameProfiles.js';
import { HiddenMenuActions } from './featureGraph.js';

const GAME_PROFILE_ID = 'default';

/** The title entry actions (data-title-action) that stay hidden while their features are off. */
export function TitleHiddenActions()
{
    return HiddenMenuActions(gameProfileAuthors[GAME_PROFILE_ID]);
}
