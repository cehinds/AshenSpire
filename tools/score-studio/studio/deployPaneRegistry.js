// The one hand-off between the topbar and the Deploy & Lists pane: the pane registers how it is
// revealed; the topbar's Configure item and status pill call it without importing the pane.
let reveal = null;

export function SetPaneRevealer(revealer)
{
    reveal = revealer;
}

/** Brings the Deploy & Lists pane into view and focuses it. */
export function RevealDeployPane()
{
    reveal?.();
}
