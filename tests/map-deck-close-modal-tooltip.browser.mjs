// PLAYWRIGHT_MODULE=/path/to/playwright node tests/map-deck-close-modal-tooltip.browser.mjs
// Starseer playtest: closing the map's deck view returns to the map, and a map tooltip never
// stands over a modal opened from the map.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';

const MAP_URL = '?shot=map&shotClass=starseer&shotSeed=OBSERVE1';
const VIEWPORTS = [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
];
const SELECTORS = {
    map: '.mapscreen',
    deckButton: '.mapscreen [data-action="deck"]',
    deckView: '.deck-view-modal',
    deckClose: '.deck-view-modal .modal-close',
    armoury: '.armoury-overlay',
    reachableNode: '.mapscreen g.reachable[data-node]',
    openTip: '.as-tip[data-open="true"]',
};
const ARMOURY_KEY = 'r';
const TOOLTIP_WAIT_MS = 1500;
const SETTLE_MS = 500;
const LOAD_TIMEOUT_MS = 120000;

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

function isShown(selector)
{
    return [...document.querySelectorAll(selector)].some((element) =>
    {
        const style = getComputedStyle(element);
        return element.getClientRects().length > 0 && style.display !== 'none';
    });
}

async function openMap(browser, baseUrl, viewport)
{
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    await page.goto(`${baseUrl}${MAP_URL}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
    await page.waitForSelector(SELECTORS.map, { timeout: LOAD_TIMEOUT_MS });
    await page.waitForTimeout(SETTLE_MS);
    return page;
}

async function checkDeckCloseReturnsToMap(page, label)
{
    await page.click(SELECTORS.deckButton);
    await page.waitForSelector(SELECTORS.deckView);
    await page.click(SELECTORS.deckClose);
    await page.waitForTimeout(SETTLE_MS);
    assert.equal(
        await page.evaluate(isShown, SELECTORS.deckView),
        false,
        `${label}: deck view closed`
    );
    assert.equal(
        await page.evaluate(isShown, SELECTORS.armoury),
        false,
        `${label}: no Armoury after close`
    );
    assert.equal(await page.evaluate(isShown, SELECTORS.map), true, `${label}: the map is back`);
}

async function checkModalHidesMapTooltip(page, label)
{
    const node = await page.waitForSelector(SELECTORS.reachableNode);
    const box = await node.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(TOOLTIP_WAIT_MS);
    assert.equal(
        await page.evaluate(isShown, SELECTORS.openTip),
        true,
        `${label}: node tooltip opens`
    );
    await page.keyboard.press(ARMOURY_KEY);
    await page.waitForSelector(SELECTORS.armoury);
    await page.waitForTimeout(TOOLTIP_WAIT_MS);
    assert.equal(
        await page.evaluate(isShown, SELECTORS.openTip),
        false,
        `${label}: no tooltip over the Armoury`
    );
}

const server = process.env.BASE_URL
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ['--no-sandbox'],
});
try
{
    const baseUrl = process.env.BASE_URL || server.url;
    for (const viewport of VIEWPORTS)
    {
        const label = `${viewport.width}x${viewport.height}`;
        const deckPage = await openMap(browser, baseUrl, viewport);
        await checkDeckCloseReturnsToMap(deckPage, label);
        await deckPage.close();
        const tipPage = await openMap(browser, baseUrl, viewport);
        await checkModalHidesMapTooltip(tipPage, label);
        await tipPage.close();
    }
    console.log('Map deck view closes to the map; opening the Armoury hides the map tooltip.');
}
catch (error)
{
    console.error(error);
    process.exitCode = 1;
}
finally
{
    await browser.close();
    await server?.close?.();
}
process.exit(process.exitCode ?? 0);
