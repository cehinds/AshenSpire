// The Properties views the registry gives right now, as the pane wants them: id, label and the
// selector of the element a view holds. A feature shown as a dock pane is not offered as a view.
// Pure; the text function and the "is its pane shown" question are passed in.
import {
    AvailableViews,
    ViewId,
} from './features.js';

/** [{ id, label, selector }] for the resolved features; `isPaneShown(id)` hides a view. */
export function CurrentViews(resolved, isPaneShown, text)
{
    return AvailableViews(resolved, isPaneShown).map(entry => (
        {
            id: ViewId(entry),
            label: text(entry.viewTitleKey),
            selector: entry.content?.view ?? null,
        }
    ));
}
