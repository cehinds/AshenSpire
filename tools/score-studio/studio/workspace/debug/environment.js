// Which environment Studio runs in: local (this computer), or the channel the page address names.
// Pure apart from CurrentEnvironment, which reads the page's own address once.
import debug from '../config/debug.json' with { type: 'json' };

const { environment } = debug;
const PATH_SEPARATOR = '/';
const FILE_PROTOCOL = 'file:';
let current = null;

function pathSegments(pathname)
{
    return pathname.split(PATH_SEPARATOR).filter(Boolean);
}

function channelOfPath(pathname)
{
    const segments = pathSegments(pathname);
    const folderAt = segments.indexOf(environment.folder);
    if (folderAt < 0)
    {
        return null;
    }
    const before = segments[folderAt - 1];
    return environment.channels.includes(before)
        ? before
        : environment.rootAliasChannel;
}

function isLocalPage(address)
{
    return address.protocol === FILE_PROTOCOL || environment.localHosts.includes(address.hostname);
}

/** The environment an address belongs to, before any ?env= override. */
export function DetectEnvironment(address)
{
    if (isLocalPage(address))
    {
        return environment.local;
    }
    return channelOfPath(address.pathname) ?? environment.unknown;
}

/** The environment after the ?env= override, which only counts where testing is allowed. */
export function ResolveEnvironment(address)
{
    const detected = DetectEnvironment(address);
    const asked = new URLSearchParams(address.search).get(environment.override.param);
    const allowed = environment.override.allowedIn.includes(detected)
        && environment.ids.includes(asked);
    return allowed
        ? asked
        : detected;
}

/** The environment of this page: local, dev, test, release or main. */
export function CurrentEnvironment()
{
    current ??= ResolveEnvironment(globalThis.location);
    return current;
}

/** Forgets the environment so the next CurrentEnvironment reads the address again (tests). */
export function ResetEnvironment()
{
    current = null;
}
