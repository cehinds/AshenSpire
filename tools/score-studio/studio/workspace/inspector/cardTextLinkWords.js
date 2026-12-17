// The words of the card text links: one lookup into studioText, keyed by the config's names.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';

const { textKeyPrefix, keyJoiner } = cardTextLinks;

/** The words for one key of the card text links (config textKeys), with its {tokens} filled. */
export function LinkWords(key, tokens)
{
    return StudioText(`${textKeyPrefix}${keyJoiner}${key}`, tokens);
}
