// What a feature module's Create(context) is given: its registry entry, the page, Studio's text
// and the change events to listen to. One shape for panes, chrome elements and status items.
import { StudioText } from '../../studioText.js';
import { OnStudioEvent, StudioEventNames } from '../studioEvents.js';

/** The context for a feature (or one of its items); `extra` adds fields such as options. */
export function FeatureContext(entry, extra = {})
{
    return {
        entry,
        document,
        text: StudioText,
        onEvent: OnStudioEvent,
        events: StudioEventNames,
        ...extra,
    };
}
