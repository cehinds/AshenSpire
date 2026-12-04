// The Properties views the registry gives right now, as the pane wants them: id, label and the
// selector of the element a view holds. A feature shown as a dock pane is not offered as a view.
// Pure; the text function and the "is its pane shown" question are passed in.
import featureTable from './features.json' with { type: 'json' };
import {
    AvailableViews,
    ViewId,
} from './features.js';

/** What the Properties pane needs of a view feature: its id, label and how it behaves. */
export function ViewDescriptor(entry, text)
{
    return {
        id: ViewId(entry),
        label: text(entry.viewTitleKey),
        selector: entry.content?.view ?? null,
        factory: entry.content?.factory ?? null,
        toolbar: entry.toolbar ?? null,
        hostsEntity: Boolean(entry.hostsEntity),
        contextLabel: entry.contextLabelKey
            ? text(entry.contextLabelKey)
            : null,
        scope: entry.scope ?? null,
        scopeTextKey: entry.scopeTextKey ?? null,
    };
}

/** The views for the resolved features; `isPaneShown(id)` hides a view. */
export function CurrentViews(resolved, isPaneShown, text)
{
    return AvailableViews(resolved, isPaneShown).map(entry => ViewDescriptor(entry, text));
}

const PANE_HOST = featureTable.hostNames.pane;
const OUTCOMES = featureTable.viewOutcomes;
const MESSAGES = featureTable.viewMessages;

/**
 * What to do when a view is asked for that the Properties pane does not have: a feature that
 * is a dock pane right now is revealed there; one that is off, or unknown, is said so. Never
 * throws. deps: { known, resolved, revealPane(id), notify(message), text(key, tokens) }.
 * Returns revealed, off or unknown.
 */
export function ResolveMissingView(viewId, deps)
{
    const feature = deps.known.find((entry) => ViewId(entry) === viewId);
    if (!feature)
    {
        deps.notify(deps.text(MESSAGES.unknown, { view: viewId }));
        return OUTCOMES.unknown;
    }
    const isOn = deps.resolved.some((entry) => entry.id === feature.id);
    if (isOn && feature.hosts?.includes(PANE_HOST) && deps.revealPane(feature.id))
    {
        return OUTCOMES.revealed;
    }
    deps.notify(deps.text(MESSAGES.off, { view: deps.text(feature.viewTitleKey) }));
    return OUTCOMES.off;
}
