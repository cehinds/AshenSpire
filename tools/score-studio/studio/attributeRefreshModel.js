// Which parts of the Attributes tab a change has to redraw, and in what order.
import config from './attributeRefresh.json' with { type: 'json' };

/** Every scope, in drawing order: what a redraw with nothing named runs. */
export const AllScopes = Object.freeze([...config.order]);

/**
 * The scopes to run for a request, in drawing order. A missing request means every scope; asking
 * for the whole editor pane makes its two sections redundant.
 */
export function ScopesToRun(requested)
{
    if (!requested)
    {
        return AllScopes.filter(scope => !config.coveredByEditor.includes(scope));
    }
    const wanted = new Set(requested);
    const hasEditor = wanted.has(config.scopes.editor);
    return AllScopes.filter(scope => wanted.has(scope)
        && !(hasEditor && config.coveredByEditor.includes(scope)));
}
