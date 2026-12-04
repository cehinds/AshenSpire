// A key written for code, read as words: pullRetreat becomes "Pull retreat", counter "Counter".
import { Capitalise } from '../../studioCore.js';

const CAMEL_BOUNDARY = /([a-z])([A-Z])/g;
const SPACED = '$1 $2';

/** The key as a short phrase with a capital first letter. */
export function ReadableName(key)
{
    const spaced = key.replace(CAMEL_BOUNDARY, SPACED);
    return spaced === key
        ? Capitalise(key)
        : Capitalise(spaced.toLowerCase());
}
