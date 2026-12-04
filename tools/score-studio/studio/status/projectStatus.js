// The project name for the status bar: the dock keeps the title bar's label out of the topbar, so
// the bar shows its text (name and unsaved mark) instead.

/** options.labelId: the project label's element id. */
export function Create({ document, options })
{
    return () => document.getElementById(options.labelId)?.textContent;
}
