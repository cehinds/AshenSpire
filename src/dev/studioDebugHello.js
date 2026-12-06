// A Studio hello updates only the view fields it names, so a badge-only hello keeps the checkpoint
// interval the first hello set.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const NO_CHECKPOINTS = 0;
const NO_BADGE = '';
const { helloFields } = protocol;

function names(payload, field)
{
    return Boolean(payload) && Object.hasOwn(payload, field);
}

export function ApplyHello(view, payload)
{
    if (names(payload, helloFields.badge))
    {
        view[helloFields.badge] = payload[helloFields.badge] ?? NO_BADGE;
    }
    if (names(payload, helloFields.checkpoints))
    {
        view[helloFields.checkpoints] = Number(payload[helloFields.checkpoints]) || NO_CHECKPOINTS;
    }
}
