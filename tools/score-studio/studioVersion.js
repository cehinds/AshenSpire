// The browser build's version and update check. The page's build version is the one the game
// shows (release.ordinal); "newer" means buildordinal.json beside the page now says more than
// it said when this page loaded. Same origin, so no CORS and no download.
import uiConfig from './desktopUi.json' with { type: 'json' };
import { BUILD_VERSION } from '../../src/buildversion.js';
import { StudioText } from './studioText.js';

const web = uiConfig.web;
const NO_CACHE = 'no-store';
const NEWER = 1;

/** Dotted numbers compared part by part; null when either has a part that is not a number. */
export function CompareVersions(left, right)
{
    const leftParts = String(left).split(web.versionSeparator).map(Number);
    const rightParts = String(right).split(web.versionSeparator).map(Number);
    const length = Math.max(leftParts.length, rightParts.length);
    for (let index = 0; index < length; index += 1)
    {
        const leftPart = leftParts[index] ?? 0;
        const rightPart = rightParts[index] ?? 0;
        if (Number.isNaN(leftPart) || Number.isNaN(rightPart))
        {
            return null;
        }
        if (leftPart !== rightPart)
        {
            return Math.sign(leftPart - rightPart);
        }
    }
    return 0;
}

/** The version buildordinal.json says now, or '' when it cannot be read. */
export async function ReadPublishedVersion(fetchImpl = fetch, base = document.baseURI)
{
    try
    {
        const url = new URL(web.versionFile, base);
        const response = await fetchImpl(url, { cache: NO_CACHE });
        if (!response.ok)
        {
            return '';
        }
        const record = await response.json();
        return [record[web.releaseField], record[web.ordinalField]].join(web.versionSeparator);
    }
    catch
    {
        return '';
    }
}

/** This page's build version: the published file at load, else the build the code carries. */
export async function LoadPageVersion(fetchImpl = fetch, base = document.baseURI)
{
    const published = await ReadPublishedVersion(fetchImpl, base);
    return published || BUILD_VERSION;
}

function channelOf(pathname)
{
    const found = new RegExp(web.channelPattern).exec(pathname);
    return found?.[1] ?? '';
}

/**
 * The same two calls the update modal makes of the desktop bridge, answered for the browser:
 * getInfo (this page's version) and checkForUpdate (reload-available, current or error).
 */
export function CreateWebUpdateAdapter(
    {
        pageVersion,
        fetchImpl = fetch,
        location = window.location,
        base = document.baseURI,
    },
)
{
    return Object.freeze({
        getInfo: async () => ({
            version: pageVersion,
            channel: channelOf(location.pathname),
        }),
        checkForUpdate: async () =>
        {
            const published = await ReadPublishedVersion(fetchImpl, base);
            if (!published)
            {
                return { status: 'error', message: StudioText('desktopUpdate.webFailed') };
            }
            const isNewer = CompareVersions(published, pageVersion) === NEWER;
            return {
                status: isNewer
                    ? 'reload-available'
                    : 'current',
                latest: { version: published },
            };
        },
    });
}
