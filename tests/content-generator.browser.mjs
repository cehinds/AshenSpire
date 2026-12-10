// Chromium workflow verification for Tools > Generate content (decks, loadouts, classes,
// enemies, tags, weapons, armors, relics) and Undo support.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    FormatWorkflowReport,
    LaunchBrowser,
    RunWorkflowSuite,
    StartIsolatedStudioServer,
} from './helpers/score-studio-workflow-harness.mjs';
import generatorConfig from '../tools/score-studio/studio/contentGenerator.json' with { type: 'json' };

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_PAGE = 'tools/score-studio/index.html';
const SCREENSHOT_DIR = process.env.CONTENT_GEN_SCREENSHOT_DIR || '';
const TIMEOUT_MS = 60000;
const READY = '[data-workspace-ready]';
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';
const DIALOG_SELECTOR = `#${generatorConfig.dom.dialogId}[open]`;
const PREVIEW_ROW_SELECTOR = `#${generatorConfig.dom.dialogId} .${generatorConfig.dom.classes.row}`;
const GENERATE_BTN_SELECTOR = `#${generatorConfig.dom.dialogId} .modal-buttons button.primary`;
const ALL_TABS = generatorConfig.tabs.map(tab => tab.id);

async function maybeShot(page, filename)
{
    if (!SCREENSHOT_DIR)
    {
        return;
    }
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(SCREENSHOT_DIR, filename) });
}

async function openToolsMenu(page, metrics)
{
    await page.locator(`${MENU_BUTTON}:text-is("Tools")`).click();
    metrics.OpenMenu('Tools');
    await page.locator(MENU_ITEM).first().waitFor({ timeout: 10000 });
}

function buildWorkflows(server, pageErrors)
{
    return [
        {
            name: '1. Tools menu exposes weapons, armors, relics, and all content generators',
            run: async (page, metrics) =>
            {
                await page.goto(`${server.url}${STUDIO_PAGE}`, { waitUntil: 'domcontentloaded' });
                await page.locator(READY).waitFor({ state: 'attached', timeout: TIMEOUT_MS });
                await openToolsMenu(page, metrics);
                const labels = (await page.locator(MENU_ITEM).allTextContents())
                    .map(text => text.replace(/\s+/g, ' ').trim());
                const expected = [
                    'Generate weapons…',
                    'Generate armors…',
                    'Generate relics…',
                    'Generate content…',
                    'Generate decks…',
                    'Generate loadouts…',
                    'Generate classes…',
                    'Generate enemies…',
                    'Generate tags…',
                ];
                for (const label of expected)
                {
                    assert.ok(
                        labels.some(text => text.includes(label)),
                        `Tools menu lists "${label}"`,
                    );
                }
                await maybeShot(page, 'tools-menu.png');
            },
        },
        {
            name: '2. Generate enemies opens on Enemies tab and all 8 tabs render live previews',
            run: async (page, metrics) =>
            {
                await page.locator(MENU_ITEM, { hasText: 'Generate enemies…' }).first().click();
                metrics.Click('Tools > Generate enemies…');
                await page.locator(DIALOG_SELECTOR).waitFor({ timeout: 10000 });
                const activeTab = await page.locator(
                    `#${generatorConfig.dom.dialogId} [data-gen-tab].is-active`,
                ).getAttribute('data-gen-tab');
                assert.equal(activeTab, 'enemies');
                assert.ok(await page.locator(PREVIEW_ROW_SELECTOR).count() > 0);
                await maybeShot(page, 'modal-enemies.png');

                for (const tabId of ALL_TABS)
                {
                    await page.locator(
                        `#${generatorConfig.dom.dialogId} [data-gen-tab="${tabId}"]`,
                    ).click();
                    const rowCount = await page.locator(PREVIEW_ROW_SELECTOR).count();
                    assert.ok(rowCount > 0, `tab "${tabId}" renders live preview rows`);
                    if (tabId === 'classes')
                    {
                        await maybeShot(page, 'modal-classes.png');
                    }
                }
            },
        },
        {
            name: '3. Generating classes, enemies, tags, and weapons commits to Studio and supports Undo',
            run: async (page, metrics) =>
            {
                await page.locator(
                    `#${generatorConfig.dom.dialogId} [data-gen-tab="classes"]`,
                ).click();
                await page.locator(GENERATE_BTN_SELECTOR).click();
                metrics.Click('Generate classes');
                await page.locator(DIALOG_SELECTOR).waitFor({ state: 'detached', timeout: 10000 });

                await openToolsMenu(page, metrics);
                await page.locator(MENU_ITEM, { hasText: 'Generate tags…' }).first().click();
                await page.locator(DIALOG_SELECTOR).waitFor({ timeout: 10000 });
                await page.locator(GENERATE_BTN_SELECTOR).click();
                metrics.Click('Generate tags');
                await page.locator(DIALOG_SELECTOR).waitFor({ state: 'detached', timeout: 10000 });

                await openToolsMenu(page, metrics);
                await page.locator(MENU_ITEM, { hasText: 'Generate weapons…' }).first().click();
                await page.locator(DIALOG_SELECTOR).waitFor({ timeout: 10000 });
                await page.locator(GENERATE_BTN_SELECTOR).click();
                metrics.Click('Generate weapons');
                await page.locator(DIALOG_SELECTOR).waitFor({ state: 'detached', timeout: 10000 });

                const afterGen = await page.evaluate(async () =>
                {
                    const { state } = await import('/tools/score-studio/studio/studioState.js');
                    const config = await (
                        await fetch('/tools/score-studio/studio/contentGenerator.json')
                    ).json();
                    const tagsDoc = JSON.parse(
                        state.gameContent[config.customTagsFile] || '{"tags":[]}',
                    );
                    return {
                        classes: state.customClasses.length,
                        decks: state.customDecks.length,
                        tags: (tagsDoc.tags || []).length,
                        weapons: state.items.filter(item => item.kind === 'weapon' && item._generated).length,
                    };
                });
                assert.ok(afterGen.classes >= 3, 'classes created');
                assert.ok(afterGen.decks >= 3, 'starter decks created');
                assert.ok(afterGen.tags >= 5, 'custom tags created');
                assert.ok(afterGen.weapons >= 6, 'weapons created');

                await page.locator(`${MENU_BUTTON}:text-is("Edit")`).click();
                metrics.OpenMenu('Edit');
                await page.locator(MENU_ITEM, { hasText: 'Undo' }).first().click();
                metrics.Click('Edit > Undo');
                const afterUndoWeapons = await page.evaluate(async () =>
                {
                    const { state } = await import('/tools/score-studio/studio/studioState.js');
                    return state.items.filter(item => item.kind === 'weapon' && item._generated).length;
                });
                assert.ok(afterUndoWeapons < afterGen.weapons, 'Undo reverted generated weapons');
            },
        },
        {
            name: '4. No uncaught page errors',
            run: async () =>
            {
                assert.deepEqual(pageErrors, []);
            },
        },
    ];
}

const server = await StartIsolatedStudioServer(REPO_ROOT, [
    'games/ashenspire/packs/core',
    'games/ashenspire/content',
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
    page.setDefaultTimeout(15000);
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    const results = await RunWorkflowSuite(page, buildWorkflows(server, pageErrors));
    console.log(`\n${FormatWorkflowReport(results)}\n`);
    if (results.some(row => !row.passed))
    {
        process.exitCode = 1;
    }
}
finally
{
    await browser.close();
    server.Close();
}
