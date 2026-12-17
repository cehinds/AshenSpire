// Starts the dock from the chosen layout, and never fails doing it: a layout that throws while it
// is applied or tried out gives way to the built-in default. Pure.
import { FreshStart } from './panelsLayoutsModel.js';
import { LayoutSurvivesTrial } from './panelsLayoutTrial.js';

/** FreshStart, or the built-in default's start when the chosen one throws or fails the trial. */
export function FreshStartSafely(layoutName, savedLayouts, defaultKey, currentFoldedKeys = [])
{
    try
    {
        const fresh = FreshStart(layoutName, savedLayouts, defaultKey, currentFoldedKeys);
        if (LayoutSurvivesTrial(fresh.panels))
        {
            return fresh;
        }
    }
    catch
    {
        // Falls through to the built-in default below.
    }
    return FreshStart(null, [], null, currentFoldedKeys);
}
