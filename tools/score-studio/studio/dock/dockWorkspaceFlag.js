// The dock workspace's switch and its saved layout: whether it is asked for, and reading the
// layout kept in storage. No DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };

/** The Settings choice kept in storage: true (on), false (off) or null when there is none. */
export function ReadDockPreference(storage, config = workspace)
{
    const { storageKey, on, off } = config.preference;
    try
    {
        const saved = storage?.getItem(storageKey);
        if (saved === on || saved === off)
        {
            return saved === on;
        }
    }
    catch
    {
        // Storage that cannot be read means no saved choice.
    }
    return null;
}

/** Saves the Settings choice; false when storage cannot be written. */
export function WriteDockPreference(storage, isOn, config = workspace)
{
    const { storageKey, on, off } = config.preference;
    try
    {
        storage.setItem(storageKey, isOn
            ? on
            : off);
        return true;
    }
    catch
    {
        return false;
    }
}

/** The query flag first (classic opts out, dock opts in), then the saved choice, then JSON. */
export function IsDockRequested(search = '', config = workspace, storage = null)
{
    const flag = config.queryFlag;
    const asked = new URLSearchParams(search).get(flag.name);
    if (asked === flag.optOutValue)
    {
        return false;
    }
    if (asked === flag.value)
    {
        return true;
    }
    return ReadDockPreference(storage, config) ?? config.enabled;
}

/** True when the dock is asked for and the window is not in the narrow layout. */
export function ShouldUseDockWorkspace({
    search = '',
    isNarrow = false,
    config = workspace,
    storage = null,
})
{
    return IsDockRequested(search, config, storage) && !isNarrow;
}

/** The saved layout, or null when there is none or it is from another version. */
export function ReadStoredLayout(storage)
{
    try
    {
        const stored = JSON.parse(storage?.getItem(workspace.storageKey));
        return stored?.version === workspace.version
            ? stored
            : null;
    }
    catch
    {
        return null;
    }
}

/** The browser's local storage, or null where it cannot be reached. */
export function DefaultStorage()
{
    try
    {
        return globalThis.localStorage;
    }
    catch
    {
        return null;
    }
}
