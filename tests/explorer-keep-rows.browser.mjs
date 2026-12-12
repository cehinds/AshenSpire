// PLAYWRIGHT_MODULE=/path/to/playwright node tests/explorer-keep-rows.browser.mjs
// An edit redraws nothing in a hidden explorer, and patches only the changed row in an open one.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/explorer-keep-rows-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, messages } = cases;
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

// Marks the file as edited with a draft, or clears it, and reports what the
// explorer's list saw: child-list changes by target, and the files whose class attribute changed.
function editWatched(page, isChanged, path)
{
    return page.evaluate(async (names) =>
    {
        const list = document.querySelector(names.listSelector);
        const row = list.querySelector(names.fileRowSelector);
        const filePath = names.path ?? row.getAttribute(names.pathAttribute);
        const seen = {
            listChildren: 0,
            childLists: 0,
            attributeRows: [],
        };
        const watcher = new MutationObserver((records) => records.forEach((record) =>
        {
            if (record.type === names.childListType)
            {
                seen.childLists += 1;
                seen.listChildren += record.target === list ? 1 : 0;
                return;
            }
            seen.attributeRows.push(record.target.getAttribute(names.pathAttribute));
        }));
        const body = document.querySelector(names.bodySelector);
        watcher.observe(body, {
            subtree: true,
            childList: true,
            attributes: true,
        });
        const { SetDraft } = await import(names.draftModule);
        SetDraft(filePath, names.isChanged ? names.draftText : null);
        await new Promise((done) => setTimeout(done, names.settleMs));
        watcher.disconnect();
        return {
            ...seen,
            path: filePath,
            listAfter: document.querySelector(names.listSelector) === list,
            changedNow: list.querySelector(names.rowTemplate.replace(names.pathToken, filePath))
                ?.classList.contains(names.changedClass) ?? false,
        };
    }, {
        ...cases,
        isChanged,
        path,
    });
}

function openFlyout(page)
{
    return page.evaluate(async (flyout) =>
    {
        const { SetEdgeFlyout } = await import(flyout.module);
        SetEdgeFlyout(flyout.zone, flyout.tab);
    }, cases.flyout);
}

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    const hidden = await editWatched(page, true);
    assert.equal(hidden.childLists, 0, Fill(messages.hidden, { count: hidden.childLists }));
    await openFlyout(page);
    await page.waitForTimeout(cases.settleMs);
    const shownRow = await page.locator(Fill(cases.nestedTemplate, {
        parent: cases.listSelector,
        child: Fill(cases.rowTemplate, { path: hidden.path }),
    }));
    assert.ok(
        (await shownRow.getAttribute(cases.classAttribute)).split(cases.classSeparator).includes(cases.changedClass),
        Fill(messages.noChange, { path: hidden.path }),
    );
    const open = await editWatched(page, false, hidden.path);
    assert.equal(open.changedNow, false, Fill(messages.noChange, { path: open.path }));
    assert.equal(open.listChildren, 0, Fill(messages.replaced, { count: open.listChildren }));
    assert.ok(open.listAfter, Fill(messages.replaced, { count: 1 }));
    assert.ok(open.attributeRows.includes(open.path), Fill(messages.noChange, { path: open.path }));
    console.log(Fill(messages.summary, { path: open.path }));
}
finally
{
    await browser.close();
    await server?.close?.();
}
