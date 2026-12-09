// The words of the card text links: one lookup into studioText, keyed by the config's names.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const { textKeyPrefix, textKeys } = cardTextLinks;
const KEY_JOINER = '.';

/** The words for one named key of the card text links, with its {tokens} filled. */
export function LinkWords(name, tokens)
{
    return StudioText(`${textKeyPrefix}${KEY_JOINER}${textKeys[name]}`, tokens);
}
