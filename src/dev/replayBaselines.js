// A replay's baselines, taken by the game before the fight is built: Studio leaves the record and
// definition changes in the tab's session storage and names them in the address.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const { baselinesParam, baselinesKey } = protocol.watch.replay;
const NO_CHANGES = [];

/** The game's half: the changes the address names, read once; none when it names none. */
export function TakeReplayBaselines(storage, params)
{
    if (!params.has(baselinesParam) || !storage)
    {
        return NO_CHANGES;
    }
    const text = storage.getItem(baselinesKey);
    storage.removeItem(baselinesKey);
    return text
        ? JSON.parse(text)
        : NO_CHANGES;
}
