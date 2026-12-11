// The card art missing banner from artBanner.json: without the art cache every card shows broken
// images, so the banner says why and how to fix it. Wire() adds its Dismiss button.
import bannerTable from './artBanner.json' with { type: 'json' };
import sources from './artSources.json' with { type: 'json' };
import { BindControls } from './kit/controlBinder.js';
import { StudioUi } from './studioState.js';

const SETTLE_EVENTS = Object.freeze([
    'load',
    'error',
]);
const ONCE = Object.freeze({ once: true });
const [VERIFIED_STATE] = Object.keys(sources.states);
const BannerActions = Object.freeze({
    open: () => StudioUi.artPacksUi?.Open(),
    dismiss: () =>
    {
        document.getElementById(bannerTable.bannerId)?.remove();
    },
});

function settled(image)
{
    return new Promise(resolve =>
    {
        if (image.complete)
        {
            return resolve();
        }
        for (const eventName of SETTLE_EVENTS)
        {
            image.addEventListener(
                eventName,
                resolve,
                ONCE,
            );
        }
    });
}

function timeout()
{
    return new Promise(resolve => setTimeout(resolve, bannerTable.timeoutMs));
}

// The page keeps the banner in its hidden legacy container, so it moves to the body to be seen.
function showBanner()
{
    const banner = document.getElementById(bannerTable.bannerId);
    if (!banner)
    {
        return;
    }
    Object.assign(banner.style, bannerTable.floatStyle);
    document.body.append(banner);
    banner.hidden = false;
}

// What the art packs route says about the packs the card art needs; null when it cannot say.
async function packsMissingFromServer()
{
    try
    {
        const response = await fetch(sources.http.endpoint);
        const body = await response.json();
        if (!body.ok)
        {
            return null;
        }
        return body.packs
            .filter(pack => bannerTable.requiredPacks.includes(pack.id))
            .some(pack => pack.state !== VERIFIED_STATE);
    }
    catch
    {
        return null;
    }
}

async function imagesMostlyFailed()
{
    const images = [...document.querySelectorAll(bannerTable.imageSelector)];
    if (!images.length)
    {
        return false;
    }
    await Promise.race([
        Promise.all(images.map(settled)),
        timeout(),
    ]);
    const failed = images.filter(image => image.complete && image.naturalWidth === 0).length;
    return failed > images.length * bannerTable.missingShare;
}

/** Shows the banner when the card art packs are not fetched, or most gallery images failed. */
export async function CheckCardArt()
{
    const missing = await packsMissingFromServer() ?? await imagesMostlyFailed();
    if (missing)
    {
        showBanner();
    }
}

/** Dismiss hides the banner, from artBanner.json's bindings. */
export function Wire()
{
    BindControls(
        bannerTable.bindings,
        BannerActions,
        { ids: bannerTable },
    );
}
