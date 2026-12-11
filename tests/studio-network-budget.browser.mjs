// PLAYWRIGHT_MODULE=/path/to/playwright node tests/studio-network-budget.browser.mjs
// Score Studio stays inside its request budgets: boot, 15 s of idle, and a Gallery reload.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/studio-network-budget-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, budgets, messages } = cases;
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
    return template.replace(/\{(\w+)\}/g, (whole, key) => values[key]);
}

function Counted(log)
{
    const missing = log.filter((entry) => entry.status === cases.missingStatus);
    const perUrl = new Map();
    missing.forEach((entry) => perUrl.set(entry.url, (perUrl.get(entry.url) ?? 0) + 1));
    return {
        requests: log.length,
        missing: missing.length,
        repeatedMissing: [...perUrl.values()].filter((count) => count > 1).length,
        projects: log.filter((entry) => entry.url.includes(cases.projectsPrefix)).length,
    };
}

function Within(stage, what, value, limit)
{
    assert.ok(value <= limit, Fill(messages.over, { stage, what, value, limit }));
}

async function run()
{
    const page = await browser.newPage({ viewport: cases.viewport });
    let log = [];
    page.on('response', (response) => log.push({
        url: response.url().replace(base, ''),
        status: response.status(),
    }));
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootSettleMs);
    const boot = Counted(log);
    Within('boot', 'requests', boot.requests, budgets.bootRequests);
    Within('boot', 'missing-file requests', boot.missing, budgets.bootMissing);
    Within('boot', 'missing files asked for twice', boot.repeatedMissing, budgets.bootRepeatedMissingUrls);
    Within('boot', 'project list requests', boot.projects, budgets.bootProjectsRequests);
    log = [];
    await page.waitForTimeout(cases.idleMs);
    const idle = Counted(log);
    Within('idle', 'requests', idle.requests, budgets.idleRequests);
    log = [];
    await page.locator(cases.reloadButtonSelector).first().click();
    await page.waitForTimeout(cases.reloadSettleMs);
    const reload = Counted(log);
    Within('reload', 'requests', reload.requests, budgets.reloadRequests);
    Within('reload', 'missing-file requests', reload.missing, budgets.reloadMissing);
    Within('reload', 'missing files asked for twice', reload.repeatedMissing, budgets.reloadRepeatedMissingUrls);
    console.log(Fill(messages.summary, {
        boot: boot.requests,
        idle: idle.requests,
        reload: reload.requests,
    }));
}

// A kept-alive connection would hold the process open after the run, so it ends itself.
run()
    .catch((error) =>
    {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(async () =>
    {
        await browser.close();
        await server?.close?.();
        process.exit();
    });
