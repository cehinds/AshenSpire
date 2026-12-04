// The dock workspace's switch and its saved layout: whether it is asked for, and reading the
// layout kept in storage. No DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };

/** True when the query string or dockWorkspace.json asks for the dock workspace. */
export function IsDockRequested(search = '', config = workspace)
{
    const flag = config.queryFlag;
    return config.enabled || new URLSearchParams(search).get(flag.name) === flag.value;
}

/** True when the dock is asked for and the window is not in the narrow layout. */
export function ShouldUseDockWorkspace({
    search = '',
    isNarrow = false,
    config = workspace,
})
{
    return IsDockRequested(search, config) && !isNarrow;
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
