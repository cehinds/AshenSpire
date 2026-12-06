// Run: STUDIO_PAGE=tools/score-studio/workspace.html node tests/score-studio-dock-workflow.browser.mjs
// A short Chromium workflow for the workspace layout, Score Studio's only layout: the default
// arrangement, View > Playtest, the bottom flyout, a floating Inspector with the Filter
// popover over it, a built-in layout, and closing and reopening a gallery section.
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    FormatWorkflowReport,
    LaunchBrowser,
    RunWorkflowSuite,
    StartIsolatedStudioServer,
} from './helpers/score-studio-workflow-harness.mjs';
import storageConfig from '../tools/score-studio/studio/config/storage.json' with { type: 'json' };

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// ?layout=mockup: the flow walks the mockup's arrangement, not the Default layout's recipe.
const STUDIO_PAGE = process.env.STUDIO_PAGE ?? 'tools/score-studio/index.html?layout=mockup';
const DRAFT_KEY = storageConfig.keys.draft;
const LAYOUT_KEY_PATTERN = /layout/i;
const TIMEOUT_MS = 60000;
const ACTION_TIMEOUT_MS = 10000;
const SETTLE_MS = 400;
const READY = '[data-workspace-ready]';
const WELL_TABS = '.well-strip .well-tab';
const ACTIVE_WELL_TAB = '.well-strip .well-tab.active';
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';
const RIGHT_INSPECTOR = '#zone-right .node[data-node="P"]';
const EDGE_TAB = '.edge-tab';
const BOTTOM_ZONE = '#zone-bottom';
const TILE = '.tile.card-shape';
const GRIP_MARK = /[×⋮]/g;
const pause = (ms = SETTLE_MS) => new Promise((done) => setTimeout(done, ms));

async function openMenu(page, metrics, name)
{
    await page.locator(`${MENU_BUTTON}:text-is("${name}")`).click();
    metrics.OpenMenu(name);
}

async function clickMenuItem(page, metrics, menuName, text)
{
    await openMenu(page, metrics, menuName);
    await page.locator(MENU_ITEM, { hasText: text }).first().click();
    metrics.Click(`${menuName} > ${text}`);
    await pause();
}

async function wellTabTexts(page)
{
    const texts = await page.locator(WELL_TABS).allTextContents();
    return texts.map((text) => text.replace(GRIP_MARK, '').trim());
}

async function sectionToggleMark(page, metrics, text)
{
    await openMenu(page, metrics, 'View');
    const mark = await page.locator(MENU_ITEM, { hasText: text }).first().locator('.ic').textContent();
    await page.keyboard.press('Escape');
    return mark.trim();
}

function buildWorkflows(server, pageErrors)
{
    return [
        {
            name: '1. Default load shows the workspace: Gallery, Inspector, Deploy & Lists, edge tab, status bar',
            run: async (page) =>
            {
                await page.goto(`${server.url}${STUDIO_PAGE}`, { waitUntil: 'domcontentloaded' });
                await page.evaluate(
                    ([draftKey, layoutPattern]) =>
                    {
                        localStorage.removeItem(draftKey);
                        Object.keys(localStorage)
                            .filter((key) => new RegExp(layoutPattern, 'i').test(key))
                            .forEach((key) => localStorage.removeItem(key));
                    },
                    [DRAFT_KEY, LAYOUT_KEY_PATTERN.source],
                );
                await page.reload({ waitUntil: 'domcontentloaded' });
                await page.locator(READY).waitFor({ state: 'attached', timeout: TIMEOUT_MS });
                await page.locator(TILE).first().waitFor({ timeout: TIMEOUT_MS });
                assert.deepEqual(await wellTabTexts(page), ['Gallery']);
                await page.locator(RIGHT_INSPECTOR).waitFor();
                await page.locator('#zone-right .node[data-node="F"]').waitFor();
                const edgeTabs = await page.locator(EDGE_TAB).allTextContents();
                assert.ok(edgeTabs.includes('Terminal'), 'the bottom edge has Terminal');
                await page.locator('.status-bar').waitFor();
            },
        },
        {
            name: '2. View: open Playtest beside the Gallery and switch back',
            run: async (page, metrics) =>
            {
                await clickMenuItem(page, metrics, 'View', 'Playtest');
                assert.deepEqual(await wellTabTexts(page), ['Gallery', 'Playtest']);
                assert.equal(
                    (await page.locator(ACTIVE_WELL_TAB).textContent()).replace(GRIP_MARK, '').trim(),
                    'Playtest',
                );
                await page.locator(WELL_TABS, { hasText: 'Gallery' }).click();
                metrics.SwitchView('Gallery tab');
                await pause();
                assert.equal(
                    (await page.locator(ACTIVE_WELL_TAB).textContent()).replace(GRIP_MARK, '').trim(),
                    'Gallery',
                );
            },
        },
        {
            name: '3. The Terminal bottom edge tab slides it out, without a second tab strip',
            run: async (page, metrics) =>
            {
                await page.locator(EDGE_TAB).first().click();
                metrics.Click('Terminal edge tab');
                await pause();
                const isOpen = await page.evaluate(
                    (selector) => document.querySelector(selector).classList.contains('flyout-open'),
                    BOTTOM_ZONE,
                );
                assert.equal(isOpen, true, 'the bottom zone is a flyout');
                await page.locator(`${BOTTOM_ZONE} .node[data-node="L"]`).waitFor();
                await page.locator(EDGE_TAB).first().click();
                await pause();
            },
        },
        {
            name: '4. Float the Inspector from its head menu, then the Filter popover paints over it',
            run: async (page, metrics) =>
            {
                await page.locator(`${RIGHT_INSPECTOR} .node-head`).first().click({ button: 'right' });
                metrics.RightClick('Inspector head');
                await page.locator(MENU_ITEM, { hasText: 'Floating window' }).click();
                metrics.Click('Floating window');
                await pause();
                await page.locator('.float-win [data-node="P"]').first().waitFor();
                await page.evaluate(() =>
                {
                    const float = document.querySelector('.float-win');
                    float.style.left = '0px';
                    float.style.top = '0px';
                    float.style.width = '1000px';
                    float.style.height = '700px';
                });
                await page.locator('#btn-gallery-filter').click();
                metrics.Click('Filter');
                await pause();
                const onTop = await page.evaluate(() =>
                {
                    const popover = [...document.querySelectorAll('.menu')]
                        .find((element) => element.offsetWidth > 0);
                    if (!popover)
                    {
                        return 'no popover';
                    }
                    const box = popover.getBoundingClientRect();
                    const hit = document.elementFromPoint(
                        box.left + (box.width / 2),
                        box.top + (box.height / 2),
                    );
                    return popover.contains(hit);
                });
                assert.equal(onTop, true, `the popover is on top of the float (${onTop})`);
                await page.keyboard.press('Escape');
            },
        },
        {
            name: '5. Window > Layouts applies Playtesting',
            run: async (page, metrics) =>
            {
                await clickMenuItem(page, metrics, 'Window', 'Playtesting');
                const centre = await wellTabTexts(page);
                assert.ok(centre.includes('Playtest'), `Playtest is in the centre (${centre.join(', ')})`);
                // Product gap: the old status bar named the layout; the workspace item stays empty.
            },
        },
        {
            name: '6. Close a gallery section from View and reopen it',
            run: async (page, metrics) =>
            {
                const before = await sectionToggleMark(page, metrics, 'Equipment');
                await clickMenuItem(page, metrics, 'View', 'Equipment');
                const after = await sectionToggleMark(page, metrics, 'Equipment');
                await clickMenuItem(page, metrics, 'View', 'Equipment');
                const again = await sectionToggleMark(page, metrics, 'Equipment');
                assert.notEqual(after, before, 'the section toggled');
                assert.equal(again, before, 'the section toggled back');
            },
        },
        {
            name: '7. No uncaught page errors',
            run: async () =>
            {
                assert.deepEqual(pageErrors, []);
            },
        },
    ];
}

const server = await StartIsolatedStudioServer(REPO_ROOT, [
    'games/ashenspire/packs/core',
    'content/source',
]);
const browser = await LaunchBrowser();
try
{
    const page = await browser.newPage({
        viewport: {
            width: 1280,
            height: 800,
        },
    });
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const results = await RunWorkflowSuite(page, buildWorkflows(server, pageErrors));
    console.log(`\n${FormatWorkflowReport(results)}\n`);
    if (results.some((result) => !result.passed))
    {
        process.exitCode = 1;
    }
}
finally
{
    await browser.close();
    server.Close();
}
