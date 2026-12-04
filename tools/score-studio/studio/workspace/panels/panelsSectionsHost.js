// What the sections need from the page around them, set once by the workspace: the view a host
// pane shows, how a pane drag starts, how a host pane renders off screen, and what runs after the
// order, a height or a part width changes. Nothing here knows what a pane holds.
const NO_VIEW = {};
const hostRenderers = new Map();
const settings = {
    viewOf: () => NO_VIEW,
    startPaneDrag: () => undefined,
    renderHost: () => null,
    onChange: () => undefined,
};

/**
 * Replaces any of the hooks. viewOf(host): the view state a host shows (a git tab, an asset tab).
 * startPaneDrag(id, startEvent, handle): begins a pane drag. renderHost(host, view): the host
 * pane drawn off screen, or null. onChange(): called after a section setting changes.
 */
export function ConfigureSections(changes)
{
    Object.assign(settings, changes);
}

/** The view state the host pane shows now; empty when the host has none. */
export function ViewOf(host)
{
    return settings.viewOf(host) || NO_VIEW;
}

export function StartPaneDrag(id, startEvent, handle)
{
    settings.startPaneDrag(id, startEvent, handle);
}

/** Registers how a host pane's sections are drawn off screen; returns the function to undo it. */
export function RegisterHostRenderer(host, render)
{
    hostRenderers.set(host, render);
    return () => hostRenderers.delete(host);
}

export function RenderHost(host, view)
{
    const own = hostRenderers.get(host);
    return own
        ? own(view)
        : settings.renderHost(host, view);
}

export function SectionsChanged()
{
    settings.onChange();
}
