// A spaced, title-cased name from an id: "ashGreatSword" becomes "Ash Great Sword".
import config from './nameFromId.json' with { type: 'json' };

const BOUNDARY = new RegExp(config.boundary);
const FIRST_LETTER = 0;
const REST_FROM = 1;

function capitalised(word)
{
    return word.charAt(FIRST_LETTER).toUpperCase() + word.slice(REST_FROM);
}

/** The id as capitalised words; an empty id gives an empty name. */
export function NameFromId(id)
{
    return String(id ?? '')
        .split(BOUNDARY)
        .filter(Boolean)
        .map(capitalised)
        .join(config.joiner);
}
