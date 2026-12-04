// Run: node tests/score-studio-dock-workflow.browser.mjs
// A short Chromium workflow for the dock workspace, which is Score Studio's default layout:
// the default arrangement, Window > Panes, the bottom flyout, a floating Properties with the
// Filter popover over it, a built-in layout, and closing and reopening a pane. The classic
// layout has its own suite (tests/score-studio-workflows.browser.mjs).
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    FormatWorkflowReport,
    LaunchBrowser,
    RunWorkflowSuite,
    StartIsolatedStudioServer,
} from './helpers/score-studio-workflow-harness.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_PATH = 'tools/score-studio/';
const DRAFT_KEY = 'ashenspire:scoreStudioDraft:v1';
const DOCK_KEYS = [
    'scoreStudio.dock.layout',
    'scoreStudio.dock.layoutName',
    'scoreStudio.dock.savedLayouts',
];
const TIMEOUT_MS = 60000;
const ACTION_TIMEOUT_MS = 10000;
const SETTLE_MS = 400;
const CENTER_TABS = '.dockws-zone-center .doc-tab';
const ACTIVE_CENTER_TAB = '.dockws-zone-center .doc-tab.is-active';
const WINDOW_MENU = '#menu-window';
const paneItem = (paneId) => `.dockws-window-item[data-dock-pane="${paneId}"]`;
const pause = (ms = SETTLE_MS) => new Promise((done) => setTimeout(done, ms));

async function openWindowMenu(page, metrics)
{
    await page.locator(WINDOW_MENU).click();
    metrics.OpenMenu('Window');
}

async function centerTabTexts(page)
{
    const texts = await page.locator(CENTER_TABS).allTextContents();
    return texts.map((text) => text.replace(/×/g, '').trim());
}

function buildWorkflows(server, pageErrors)
{
    return [
        {
            name: '1. Default load shows the dock: Gallery, Inspector, Deploy & Lists, edge tabs, status bar',
            run: async (page) =>
            {
                await page.goto(`${server.url}${STUDIO_PATH}`, { waitUntil: 'domcontentloaded' });
                await page.evaluate(
                    (keys) => keys.forEach((key) => localStorage.removeItem(key)),
                    [DRAFT_KEY, ...DOCK_KEYS],
                );
                await page.reload({ waitUntil: 'domcontentloaded' });
                await page.locator('.dockws-root').waitFor({ timeout: TIMEOUT_MS });
                await page.locator('.studio-card-tile').first().waitFor({ timeout: TIMEOUT_MS });
                assert.deepEqual(await centerTabTexts(page), ['Gallery']);
                await page.locator('.dockws-zone-right .dockws-pane[data-pane="properties"]').waitFor();
                await page.locator('.dockws-zone-right .dockws-pane[data-pane="deploy"]').waitFor();
                const edgeTabs = await page.locator('.dockws-edge-bottom .edge-tab').allTextContents();
                for (const name of ['Effects', 'Sandbox', 'Play'])
                {
                    assert.ok(edgeTabs.includes(name), `the bottom edge has ${name}`);
                }
                await page.locator('[data-feature="statusBar"]').waitFor();
            },
        },
        {
            name: '2. Window > Panes: open Items beside the Gallery and switch back',
            run: async (page, metrics) =>
            {
                await openWindowMenu(page, metrics);
                await page.locator(paneItem('items')).click();
                metrics.Click('Window > Panes > Items');
                await pause();
                assert.deepEqual(await centerTabTexts(page), ['Gallery', 'Items']);
                assert.equal(
                    (await page.locator(ACTIVE_CENTER_TAB).textContent()).replace(/×/g, '').trim(),
                    'Items',
                );
                await page.locator(`${CENTER_TABS}[data-pane="cards"]`).click();
                metrics.SwitchView('Gallery tab');
                await pause();
                assert.equal(
                    (await page.locator(ACTIVE_CENTER_TAB).textContent()).replace(/×/g, '').trim(),
                    'Gallery',
                );
            },
        },
        {
            name: '3. The Sandbox bottom edge tab slides it out, without a second tab strip',
            run: async (page, metrics) =>
            {
                await page.locator('.dockws-edge-bottom .edge-tab[data-pane="sandbox"]').click();
                metrics.Click('Sandbox edge tab');
                await pause();
                const isOpen = await page.evaluate(() => document
                    .querySelector('.dockws-zone-bottom')
                    .classList.contains('is-flyout'));
                assert.equal(isOpen, true, 'the bottom zone is a flyout');
                await page.locator('.dockws-zone-bottom [data-pane="sandbox"].dockws-pane').waitFor();
                const stripShown = await page.locator('.dockws-zone-bottom .doc-tabs').isVisible();
                assert.equal(stripShown, false, 'the flyout shows no doc tabs of its own');
                await page.locator('.dockws-edge-bottom .edge-tab[data-pane="sandbox"]').click();
                await pause();
            },
        },
        {
            name: '4. Float Properties from the dock menu, then the Filter popover paints over it',
            run: async (page, metrics) =>
            {
                await page.locator('.dockws-zone-right [data-pane="properties"] .dockws-pane-head')
                    .first()
                    .click({ button: 'right' });
                metrics.RightClick('Inspector head');
                await page.locator('.studio-context-item', { hasText: 'Floating window' }).click();
                metrics.Click('Floating window');
                await pause();
                await page.locator('.dockws-float [data-pane="properties"]').first().waitFor();
                await page.evaluate(() =>
                {
                    const float = document.querySelector('.dockws-float');
                    float.style.left = '0px';
                    float.style.top = '0px';
                    float.style.width = '1000px';
                    float.style.height = '700px';
                });
                await page.locator('.b-row button', { hasText: /^Filter/ }).first().click();
                metrics.Click('Filter');
                await pause();
                const onTop = await page.evaluate(() =>
                {
                    const popover = [...document.querySelectorAll('[class*="filter-menu"]')]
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
                await openWindowMenu(page, metrics);
                await page.locator('[data-dock-layout="Playtesting"]').click();
                metrics.Click('Layouts > Playtesting');
                await pause();
                const status = await page.locator('[data-feature="statusBar"]').textContent();
                assert.ok(status.includes('Playtesting'), 'the status bar names the layout');
                const centre = await centerTabTexts(page);
                assert.ok(centre.includes('Play'), `Play is in the centre (${centre.join(', ')})`);
            },
        },
        {
            name: '6. Close a pane from Window > Panes and reopen it',
            run: async (page, metrics) =>
            {
                await openWindowMenu(page, metrics);
                await page.locator(paneItem('items')).click();
                metrics.Click('Window > Panes > Items (toggle)');
                await pause();
                await openWindowMenu(page, metrics);
                const checked = () => page.locator(paneItem('items')).getAttribute('aria-checked');
                const after = await checked();
                await page.locator(paneItem('items')).click();
                metrics.Click('Window > Panes > Items (toggle again)');
                await pause();
                await openWindowMenu(page, metrics);
                const before = await checked();
                assert.notEqual(after, before, 'the pane toggled between closed and open');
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
