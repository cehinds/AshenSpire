// PLAYWRIGHT_MODULE=/path/to/playwright node tests/gallery-keep-tiles.browser.mjs
// Redrawing the Cards gallery for a selection or history change replaces no tile, face or image.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/gallery-keep-tiles-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, modules } = cases;
const { chromium } = createRequire(import.meta.url)(process.env[env.playwright] || cases.defaultPlaywright);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });

function Fill(template, values)
{
    const token = new RegExp(cases.tokenPattern, cases.tokenFlags);
    return template.replace(token, (whole, key) => values[key]);
}

function redrawWatched(page)
{
    return page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        const { RequestGalleryRedraw } = await import(names.modules.redraw);
        const selectors = [names.tileSelector, names.faceSelector, names.imageTag];
        const selector = selectors.join(names.joiner);
        const isWatched = (node) => node.nodeType === Node.ELEMENT_NODE
            && (node.matches(selector) || node.querySelector(selector));
        let replaced = 0;
        const watcher = new MutationObserver((records) => records
            .filter((record) => record.type === names.childListType)
            .forEach((record) => [...record.addedNodes, ...record.removedNodes]
                .filter(isWatched)
                .forEach(() => { replaced += 1; })));
        watcher.observe(document.querySelector(names.galleryRoot), { subtree: true, childList: true });
        for (let index = 0; index < names.redraws; index += 1)
        {
            state.selectedCardId = state.cards[index % state.cards.length].id;
            RequestGalleryRedraw();
            await new Promise((done) => setTimeout(done, names.wait));
        }
        watcher.disconnect();
        return replaced;
    }, {
        modules,
        tileSelector: cases.tileSelector,
        faceSelector: cases.faceSelector,
        imageTag: cases.imageTag,
        joiner: cases.selectorJoiner,
        childListType: cases.childListType,
        galleryRoot: cases.galleryRoot,
        redraws: cases.redraws,
        wait: cases.drawWaitMs,
    });
}

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    const replaced = await redrawWatched(page);
    assert.equal(replaced, 0, Fill(cases.message, { count: replaced, redraws: cases.redraws }));
    console.log(Fill(cases.summary, { redraws: cases.redraws }));
}
finally
{
    await browser.close();
    await server?.close?.();
}
