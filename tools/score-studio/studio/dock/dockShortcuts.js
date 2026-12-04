// The dock layout shortcut: which layout number a key event asks for, and running it. The key
// handling is here, not in shortcuts.js, so it can be tested without the Studio's whole boot.
import shortcutTable from '../shortcuts.json' with { type: 'json' };
import workspace from './dockWorkspace.json' with { type: 'json' };

const FIRST_NUMBER = 1;
const LAYOUT_SHORTCUT = shortcutTable.dockLayouts;
const MAX_NUMBER = workspace.layoutBook.numberedShortcuts;

function numberOfCode(code)
{
    const prefix = LAYOUT_SHORTCUT.codePrefix;
    const digits = code?.startsWith(prefix)
        ? code.slice(prefix.length)
        : '';
    const number = /^\d+$/.test(digits)
        ? Number(digits)
        : NaN;
    return number >= FIRST_NUMBER && number <= MAX_NUMBER
        ? number
        : null;
}

/** The layout number (1 is the first) a Ctrl+Alt+digit event asks for, or null. */
export function DockLayoutShortcutNumber(event)
{
    const hasModifiers = (event.ctrlKey || event.metaKey) && event.altKey === LAYOUT_SHORTCUT.alt;
    return hasModifiers
        ? numberOfCode(event.code)
        : null;
}

/**
 * Runs the shortcut for a keydown: applies the layout and stops the browser's own handling, but
 * not in a text field, not while a dialog is open, and not when nothing was applied.
 * deps: { isTextEntry(target), apply(number) returns whether a layout was applied }.
 */
export function HandleDockLayoutShortcut(event, deps)
{
    const number = DockLayoutShortcutNumber(event);
    if (!number || deps.isTextEntry(event.target))
    {
        return false;
    }
    if (document.querySelector(workspace.openDialogSelector) || !deps.apply(number))
    {
        return false;
    }
    event.preventDefault();
    return true;
}
