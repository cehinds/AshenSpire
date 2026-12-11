// PLAYWRIGHT_MODULE=/path/to/playwright node tests/studio-network-budget.browser.mjs
// Score Studio boots without page errors, asks for no missing picture twice, and is quiet idle.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/studio-network-budget-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, messages, limits, checkNames } = cases;
const { chromium } = createRequire(import.meta.url)(process.env[env.playwright] || cases.defaultPlaywright);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({
    executablePath: process.env[env.chrome] || undefined,
});
const tokenPattern = new RegExp(cases.tokenPattern, cases.tokenFlags);

function Fill(template, values)
{
    return template.replace(tokenPattern, (whole, key) => values[key]);
}

function RepeatedMissing(log)
{
    const perUrl = new Map();
    log
        .filter((entry) => entry.status === cases.missingStatus)
        .forEach((entry) => perUrl.set(entry.url, (perUrl.get(entry.url) ?? 0) + 1));
    return [...perUrl.values()].filter((count) => count > 1).length;
}

function Check(name, value, detail = '')
{
    const limit = limits[name];
    assert.ok(value <= limit, Fill(messages[name], { value, limit, detail }));
}

async function run()
{
    const page = await browser.newPage({ viewport: cases.viewport });
    const log = [];
    const errors = [];
    page.on(cases.pageErrorEvent, (error) => errors.push(error.message));
    page.on(cases.responseEvent, (response) => log.push({
        url: response.url(),
        status: response.status(),
    }));
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootSettleMs);
    Check(checkNames.pageErrors, errors.length, errors.join(cases.separator));
    const repeated = RepeatedMissing(log);
    Check(checkNames.repeatedMissing, repeated);
    log.length = 0;
    await page.waitForTimeout(cases.idleMs);
    Check(checkNames.idleRequests, log.length);
    console.log(Fill(messages.summary, { repeated, idle: log.length }));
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
