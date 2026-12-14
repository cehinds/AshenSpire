import config from './focus.json' with { type: 'json' };

const last = new WeakMap();

function available(control)
{
    return control && !control.disabled && control.tabIndex >= 0
        && !control.closest(config.skip) && control.getClientRects().length
        && control.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false;
}

function target({ root, first })
{
    const pane = document.querySelector(root);
    if (!pane)
    {
        return null;
    }
    const saved = last.get(pane);
    const control = pane.contains(saved) && available(saved)
        ? saved
        : [...pane.querySelectorAll(first)].find(available)
            ?? [...pane.querySelectorAll(config.fallback)].find(available);
    return control && { pane, control };
}

/**
 * Move focus between visible work areas without changing selection.
 * @param {number} step Positive for forward, negative for reverse.
 * @returns {boolean} Whether a visible target was found.
 */
export function CyclePane(step)
{
    const panes = config.panes.map(target).filter(Boolean);
    if (!panes.length)
    {
        return false;
    }
    const current = panes.findIndex(item => item.pane.contains(document.activeElement));
    if (current >= 0)
    {
        last.set(panes[current].pane, document.activeElement);
    }
    const from = current < 0 && step < 0
        ? 0
        : current;
    const next = panes[(from + step + panes.length) % panes.length].control;
    next.focus({ preventScroll: true });
    next.scrollIntoView(config.scroll);
    return true;
}
