// The port the live Studio overlays read and notify through, so the model stays DOM-free.
// A headless host answers until a UI adapter installs the browser one.
const headlessHost = {
    readOverlay()
    {
        return null;
    },
    notifyRefresh()
    {
    },
};

let activeHost = headlessHost;

export function InstallLiveOverlayHost(host)
{
    activeHost = host || headlessHost;
}

export function ReadLiveOverlay(storageKey, debugQueryFlag)
{
    return activeHost.readOverlay(storageKey, debugQueryFlag);
}

export function NotifyLiveOverlayRefresh(eventName)
{
    activeHost.notifyRefresh(eventName);
}
