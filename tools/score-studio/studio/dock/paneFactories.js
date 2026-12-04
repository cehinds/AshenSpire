// Names the functions that build a pane's content, for features that have no panel in the page
// to take over (content.paneFactory in features.json).
const factories = new Map();

/** Names a function(entry) that returns the element a pane holds. */
export function RegisterPaneFactory(name, factory)
{
    factories.set(name, factory);
}

/** The element the named factory builds for this pane entry, or null when there is none. */
export function BuildPaneContent(name, entry)
{
    return factories.get(name)?.(entry) ?? null;
}
