// Names each mounted combat, so a cause id (which counts from 1 in every combat) is never read
// against another one. A combat built again for a rewind is a new combat and gets a new name.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const { idPrefix } = protocol.causeRef;
const FIRST_NUMBER = 1;
const names = new WeakMap();
const TOKEN_RADIX = 36;
const TOKEN_START = 2;
// A reloaded game counts from 1 again, so each page also has its own token.
const pageToken = Math.random().toString(TOKEN_RADIX).slice(TOKEN_START);
const counter = { next: FIRST_NUMBER };

/** The name of this combat, made the first time it is asked for. */
export function CombatIdOf(combat)
{
    if (!combat)
    {
        return null;
    }
    if (!names.has(combat))
    {
        names.set(combat, `${idPrefix}${pageToken}-${counter.next}`);
        counter.next += FIRST_NUMBER;
    }
    return names.get(combat);
}
