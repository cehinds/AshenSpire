// Names each mounted combat, so a cause id (which counts from 1 in every combat) is never read
// against another one. A combat built again for a rewind is a new combat and gets a new name.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const {
    idPrefix,
    idSeparator,
    firstNumber,
    tokenRadix,
    tokenStart,
} = protocol.causeRef;
const names = new WeakMap();
// A reloaded game counts from 1 again, so each page also has its own token.
const pageToken = Math.random().toString(tokenRadix).slice(tokenStart);
const counter = { next: firstNumber };

/** The name of this combat, made the first time it is asked for. */
export function CombatIdOf(combat)
{
    if (!combat)
    {
        return null;
    }
    if (!names.has(combat))
    {
        names.set(combat, [idPrefix, pageToken, counter.next].join(idSeparator));
        counter.next += firstNumber;
    }
    return names.get(combat);
}
