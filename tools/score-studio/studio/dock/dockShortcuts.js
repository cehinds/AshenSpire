// The dock layout shortcut: which layout number a key event asks for. Pure, no DOM, no listeners.
import shortcutTable from '../shortcuts.json' with { type: 'json' };

const FIRST_NUMBER = 1;
const LAYOUT_SHORTCUT = shortcutTable.dockLayouts;

/** The layout number (1 is the first) a Ctrl+Alt+digit event asks for, or null. */
export function DockLayoutShortcutNumber(event)
{
    const hasModifiers = (event.ctrlKey || event.metaKey) && event.altKey === LAYOUT_SHORTCUT.alt;
    const index = LAYOUT_SHORTCUT.codes.indexOf(event.code);
    return hasModifiers && index >= 0
        ? index + FIRST_NUMBER
        : null;
}
