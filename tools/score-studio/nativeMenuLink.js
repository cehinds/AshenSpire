// Joins the native menu to the page: a command id sent by the app runs the menu entry with that
// id, and the in-page menu bar is hidden because the native bar replaces it.
const NATIVE_MENU_CLASS = 'studio-native-menu';

/**
 * Runs `run(commandId)` for each id the app sends that `isKnown` accepts, hides the bar named
 * by `menubarId` and returns the unsubscribe function; null when the bridge has no menu events.
 */
export function ConnectNativeMenu({ adapter, run, isKnown, menubar })
{
    if (!adapter)
    {
        return null;
    }
    menubar.hidden = true;
    document.body.classList.add(NATIVE_MENU_CLASS);
    return adapter.onMenuCommand((commandId) =>
    {
        if (isKnown(commandId))
        {
            run(commandId);
        }
    });
}
