// Whether a tab or pane is being dragged now: edge tabs read it so they do not slide out their
// flyout under a drag.
const state = { dragging: false };

/** True while a pane or edge tab is being dragged. */
export function IsTabDragging()
{
    return state.dragging;
}

/** Marks a drag started or ended. */
export function SetTabDragging(dragging)
{
    state.dragging = Boolean(dragging);
}
