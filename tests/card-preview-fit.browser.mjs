// PLAYWRIGHT_MODULE=/path/to/playwright node tests/card-preview-fit.browser.mjs
// The Card preview, in fit mode, never needs a horizontal scrollbar at any pane width.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/card-preview-fit-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, modules } = cases;
const { chromium } = createRequire(import.meta.url)(process.env[env.playwright] || cases.defaultPlaywright);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({
    executablePath: process.env[env.chrome] || undefined,
});

function Fill(template, values)
{
    const token = new RegExp(cases.tokenPattern, cases.tokenFlags);
    return template.replace(token, (whole, key) => values[key]);
}

async function openPreview(page)
{
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    await page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        state.selectedCardId = state.cards[0].id;
        const host = await import(names.modules.host);
        const reveal = await import(names.modules.reveal);
        reveal.RevealRulesPane();
        await host.ShowGameRulesSection(names.sectionId);
    }, { modules, sectionId: cases.sectionId });
}

function measureAt(page, width)
{
    return page.evaluate(async (names) =>
    {
        const root = document.querySelector(names.rootSelector);
        root.style.width = names.width + names.unit;
        root.style.height = names.height + names.unit;
        const pane = await import(names.pane);
        pane.DrawCardPreview();
        await new Promise((done) => setTimeout(done, names.wait));
        return {
            scrollWidth: root.scrollWidth,
            clientWidth: root.clientWidth,
            fit: root.classList.contains(names.fitClass),
        };
    }, {
        rootSelector: cases.rootSelector,
        fitClass: cases.fitClass,
        pane: modules.pane,
        width,
        height: cases.paneHeightPx,
        wait: cases.drawWaitMs,
        unit: cases.unit,
    });
}

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await openPreview(page);
    for (const width of cases.widths)
    {
        const measured = await measureAt(page, width);
        const message = Fill(cases.message, { ...measured, width });
        assert.ok(measured.fit, message);
        assert.ok(measured.scrollWidth <= measured.clientWidth, message);
    }
    console.log(Fill(cases.summary, { widths: cases.widths.join(cases.joiner) }));
}
finally
{
    await browser.close();
    await server?.close?.();
}
