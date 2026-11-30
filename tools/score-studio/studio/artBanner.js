// The card art missing banner from artBanner.json: without the art cache every card shows broken
// images, so the banner says why and how to fix it. Wire() adds its Dismiss button.
import bannerTable from './artBanner.json' with { type: 'json' };
import { DomEvent } from './kit/dom.js';

const SETTLE_EVENTS = Object.freeze([
    'load',
    'error',
]);
const ONCE = Object.freeze({ once: true });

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

/** Waits for the gallery images, then shows the banner when most of them failed. */
export async function CheckCardArt()
{
    const images = [...document.querySelectorAll(bannerTable.imageSelector)];
    if (!images.length)
    {
        return;
    }
    await Promise.race([
        Promise.all(images.map(settled)),
        timeout(),
    ]);
    const failed = images.filter(image => image.complete && image.naturalWidth === 0).length;
    if (failed > images.length * bannerTable.missingShare)
    {
        document.getElementById(bannerTable.bannerId).hidden = false;
    }
}

/** Dismiss hides the banner. */
export function Wire()
{
    document.getElementById(bannerTable.dismissId).addEventListener(DomEvent.Click, () =>
    {
        document.getElementById(bannerTable.bannerId).hidden = true;
    });
}
