// PLAYWRIGHT_MODULE=/path/to/playwright node tests/studio-network-budget.browser.mjs
// Score Studio stays inside its request budgets: first visit, idle, warm reload and Gallery reload.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/studio-network-budget-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, messages } = cases;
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

function Within(stage, counted)
{
    Object.entries(stage.limits).forEach(([metric, limit]) =>
    {
        const message = Fill(messages.over, {
            stage: stage.id,
            what: cases.metricWords[metric],
            value: counted[metric],
            limit,
        });
        assert.ok(counted[metric] <= limit, message);
    });
}

const ACTIONS = {
    start: (page) => page.goto(new URL(cases.startPath, base).href),
    wait: () => Promise.resolve(),
    reload: (page) => page.reload(),
    click: (page) => page.locator(cases.reloadButtonSelector).first().click(),
};

async function RunStage(page, stage, log)
{
    log.length = 0;
    await ACTIONS[stage.action](page);
    await page.waitForTimeout(stage.settleMs);
    const counted = Counted(log);
    Within(stage, counted);
    return Fill(messages.count, {
        stage: stage.id,
        value: counted.requests,
    });
}

async function run()
{
    const page = await browser.newPage({ viewport: cases.viewport });
    const log = [];
    page.context().on(cases.responseEvent, (response) =>
    {
        if (!response.fromServiceWorker())
        {
            log.push({
                url: response.url().replace(base, ''),
                status: response.status(),
            });
        }
    });
    const counts = [];
    for (const stage of cases.stages)
    {
        counts.push(await RunStage(page, stage, log));
    }
    console.log(Fill(messages.summary, { counts: counts.join(messages.countJoin) }));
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
