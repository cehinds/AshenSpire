// The class a ?shot= run opens with. A class the address names is used when the profile has it
// open; otherwise the run opens with the profile's own starting class, the way New Game does.
import { gameProfileClassAvailable, StartingClassId } from '../model/gameProfileRun.js';

const STOCK_CLASS_ID = 'reaver';

/** The class id for a shot run, or null when the profile has no class open to start with. */
export function ResolveShotClass({ requested, classIds, gameProfile, meta })
{
    if (!gameProfile)
    {
        return classIds.includes(requested)
            ? requested
            : STOCK_CLASS_ID;
    }
    const subject = { gameProfile };
    const requestedIsOpen = classIds.includes(requested)
        && gameProfileClassAvailable(subject, meta, requested);
    return requestedIsOpen
        ? requested
        : StartingClassId(subject, classIds, meta);
}
