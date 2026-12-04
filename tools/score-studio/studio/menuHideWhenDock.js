// Marks the menu element just built for a table entry that the dock workspace replaces; the dock
// stylesheet hides marked elements while the dock is on. No listeners.

/** Marks the panel's last element when `entry` says hideWhenDock; `attribute` names the mark. */
export function MarkHideWhenDock(panel, entry, attribute)
{
    if (entry.hideWhenDock)
    {
        [...panel.children].at(-1)?.setAttribute(attribute, '');
    }
}
