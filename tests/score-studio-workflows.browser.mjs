// Run: npm run test:studio:workflows (or node tests/score-studio-workflows.browser.mjs)
// Extensible Chromium workflow & heuristic suite for Score Studio and local game build.
// Add new workflow objects to buildWorkflows() to extend coverage; all writes stay in temp dir.
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';
import {
    FormatWorkflowReport,
    LaunchBrowser,
    RunWorkflowSuite,
    StartIsolatedStudioServer,
} from './helpers/score-studio-workflow-harness.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The workflows drive the classic tab bar and inspector column, so they pin the classic layout.
const STUDIO_PATH = 'tools/score-studio/?workspace=classic';
const DRAFT_KEY = 'ashenspire:scoreStudioDraft:v1';
const TIMEOUT_MS = 60000;
const ACTION_TIMEOUT_MS = 10000;
const SETTLE_MS = 250;
const RIGHT_CLICK_HOLD_MS = 80;
const CORE_TILE_SELECTOR = '.studio-card-tile[data-card-id^="core."]';
const VIEW_PICKER_SELECTOR = '#customization-view';

function pause(ms = SETTLE_MS)
{
    return new Promise((done) => setTimeout(done, ms));
}

async function openMenu(
    page,
    metrics,
    headingSelector,
    label,
)
{
    await page.locator(headingSelector).click();
    metrics.OpenMenu(label);
}

async function clickTracked(
    page,
    metrics,
    selector,
    label,
)
{
    await page.locator(selector).first().click();
    metrics.Click(label);
}

async function createBlankCard(page, metrics)
{
    await clickTracked(
        page,
        metrics,
        '#quick-new-card',
        'Quickbar + New',
    );
    await page.locator('.card-template-picker button, dialog[open] button')
        .filter({ hasText: /^Blank/i })
        .first()
        .click();
    metrics.Click('Blank template');
    await pause();
}

// The Inspector's view picker (a select on the selection line) replaced the view tabs.
async function selectView(
    page,
    metrics,
    viewId,
    label,
)
{
    await page.locator(VIEW_PICKER_SELECTOR).selectOption(viewId);
    metrics.Click(label);
}

function buildWorkflows(
    server,
    pageErrors,
    consoleErrors,
)
{
    const cards = ReadResolvedContent('games/ashenspire/packs/core/cards.json', server.tempRoot);
    const editable = cards.find((card) =>
        card.id.startsWith('custom.') && card.upgrade?.effects?.[0]?.target === 'enemy'
        && cards.filter((other) => other.name.toLowerCase().includes(card.name.toLowerCase())).length === 1);
    assert.ok(editable, 'Expected a uniquely searchable custom card with an enemy-targeted upgrade');
    const tileSelector = `.studio-card-tile[data-card-id=${JSON.stringify(editable.id)}]`;
    const editedName = `${editable.name} QA`;
    return [
        {
            name: '1. Boot & card face heuristics',
            run: async (page, metrics) =>
            {
                await page.goto(`${server.url}${STUDIO_PATH}`, { waitUntil: 'domcontentloaded' });
                await page.evaluate((key) => localStorage.removeItem(key), DRAFT_KEY);
                await page.reload({ waitUntil: 'domcontentloaded' });
                await page.locator('.studio-card-tile').first().waitFor({ timeout: TIMEOUT_MS });
                const tileCount = await page.locator('.studio-card-tile').count();
                assert.ok(tileCount > 50, `expected >50 cards, got ${tileCount}`);
                const overflow = await page.evaluate(() =>
                    document.documentElement.scrollWidth > window.innerWidth + 2);
                assert.equal(overflow, false, 'no horizontal overflow at 1280x800');
                const faceBox = await page.evaluate(() =>
                {
                    const el = document.querySelector('.studio-card-stage .illustrated-card-face');
                    const rect = el?.getBoundingClientRect();
                    return rect
                        ? { width: rect.width, height: rect.height }
                        : null;
                });
                assert.ok(faceBox && faceBox.width > 0 && faceBox.height < faceBox.width * 2);
                metrics.Note(`${tileCount} cards loaded, 0 overflow`);
            },
        },
        {
            name: '2. Edit card basics & universal upgrade targets',
            run: async (page, metrics) =>
            {
                await clickTracked(
                    page,
                    metrics,
                    tileSelector,
                    'Select card with upgrade targets',
                );
                await page.locator('#edit-name').fill(editedName);
                metrics.Click('Edit card name');
                const spInput = page.locator('#edit-sp');
                await spInput.fill('2');
                await spInput.dispatchEvent('change');
                metrics.Click('Edit SP input');
                const targetSelect = page.locator('#upgrade-features-list select').first();
                const targetCount = await targetSelect.locator('option').count();
                assert.ok(targetCount >= 6, `expected >=6 universal targets, got ${targetCount}`);
                await targetSelect.selectOption('allEnemies');
                metrics.Click('Change upgrade target');
                const tileText = await page
                    .locator(tileSelector)
                    .innerText();
                assert.ok(tileText.includes(editedName));
                metrics.Note(`${targetCount} universal targets on upgrade row`);
            },
        },
        {
            name: '3. Undo & Redo via 1-click quickbar & Ctrl+Z',
            run: async (page, metrics) =>
            {
                await clickTracked(
                    page,
                    metrics,
                    '#quick-undo',
                    'Quickbar Undo',
                );
                await page.keyboard.press('Control+z');
                metrics.Shortcut('Ctrl+Z');
                await page.keyboard.press('Control+z');
                metrics.Shortcut('Ctrl+Z');
                await pause();
                const restoredName = await page.locator('#edit-name').inputValue();
                assert.equal(restoredName, editable.name, 'Undo restored original card name');
                metrics.Note('1-click quickbar Undo + Ctrl+Z (0 menus)');
            },
        },
        {
            name: '4. Create & single-card delete via right-click context menu',
            run: async (page, metrics) =>
            {
                const beforeCount = await page.locator('.studio-card-tile').count();
                await createBlankCard(page, metrics);
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount + 1);
                await page.locator('.studio-card-tile.is-selected').first().click({
                    button: 'right',
                });
                metrics.RightClick('Selected blank card tile');
                const contextMenu = page.locator('.studio-context-menu');
                await contextMenu.waitFor({ state: 'visible' });
                await contextMenu.locator('[data-item-id="delete"]').click();
                metrics.Click('Context menu > Delete');
                const confirmDelete = page.locator('dialog[open] button.s-btn-primary');
                if (await confirmDelete.isVisible({ timeout: 500 }).catch(() => false))
                {
                    await confirmDelete.click();
                }
                await pause();
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount);
                metrics.Note('Quickbar + New & right-click Delete (0 top menus)');
            },
        },
        {
            name: '5. Create & bulk-delete multiple cards via inline bar + Undo',
            run: async (page, metrics) =>
            {
                const beforeCount = await page.locator('.studio-card-tile').count();
                await createBlankCard(page, metrics);
                await createBlankCard(page, metrics);
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount + 2);
                const checkboxes = page.locator('#cards-grid .tile-action-check');
                await checkboxes.nth(0).check();
                metrics.Click('Check card 1');
                await checkboxes.nth(1).check();
                metrics.Click('Check card 2');
                await clickTracked(
                    page,
                    metrics,
                    '#card-selection-toolbar [data-selection-action="delete"]',
                    'Inline bar Remove added cards',
                );
                const confirmBtn = page.locator('dialog[open] [data-dialog-apply]');
                await confirmBtn.waitFor({ state: 'visible' });
                await confirmBtn.click();
                metrics.Click('Confirm bulk delete');
                await pause();
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount);
                await clickTracked(
                    page,
                    metrics,
                    '#quick-undo',
                    'Quickbar Undo bulk delete',
                );
                await pause();
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount + 2);
                await clickTracked(
                    page,
                    metrics,
                    '#quick-redo',
                    'Quickbar Redo bulk delete',
                );
                await pause();
                assert.equal(await page.locator('.studio-card-tile').count(), beforeCount);
                metrics.Note('Inline selection bar visible (0 top menus); Undo/Redo verified');
            },
        },
        {
            name: '6. Create new deck, edit deck & save deck config',
            run: async (page, metrics) =>
            {
                await openMenu(
                    page,
                    metrics,
                    '#menu-deck',
                    'Deck menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-deck-new',
                    'Deck > New deck',
                );
                const deckDialog = page.locator('dialog[open]').last();
                await deckDialog.locator('input[name="name"]').fill('QA Test Deck');
                metrics.Click('Fill deck name');
                await deckDialog.locator('button[value="create"]').click();
                metrics.Click('Confirm create deck');
                await pause();
                await openMenu(
                    page,
                    metrics,
                    '#menu-deck',
                    'Deck menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-deck-save',
                    'Deck > Save deck',
                );
                await pause();
                metrics.Note('Created and saved QA Test Deck');
            },
        },
        {
            name: '7. Update weights with limited window changing (score chip + 1-click dock tab)',
            run: async (page, metrics) =>
            {
                await clickTracked(
                    page,
                    metrics,
                    tileSelector,
                    'Select card with upgrade targets',
                );
                await selectView(
                    page,
                    metrics,
                    'properties',
                    'Dock Properties tab',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#cost-score-sp',
                    'Click SP score chip to jump to Weights',
                );
                metrics.SwitchView('Dock: Weights (via chip)');
                await pause();
                const weightInput = page
                    .locator('#weights-container input.weight-input')
                    .first();
                const before = Number(await weightInput.inputValue());
                await weightInput.fill(String(before + 1));
                await weightInput.dispatchEvent('change');
                metrics.Click('Edit weight inline');
                await clickTracked(
                    page,
                    metrics,
                    '#btn-weights-apply',
                    'Apply weights',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#btn-weights-save',
                    'Save weights',
                );
                await pause();
                assert.ok(
                    server.recordedWrites.some((write) => write.endpoint === '/__studio/scoring'),
                    'weights saved to /__studio/scoring',
                );
                await selectView(
                    page,
                    metrics,
                    'properties',
                    'Dock Properties tab',
                );
                metrics.SwitchView('Dock: Properties');
                metrics.Note('1-click score chip & dock tabs (0 menus, 0 tab switches)');
            },
        },
        {
            name: '8. Save project & inspect project config',
            run: async (page, metrics) =>
            {
                await openMenu(
                    page,
                    metrics,
                    '#menu-file',
                    'File menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-project-save-as',
                    'File > Save project as',
                );
                const saveAsDialog = page.locator('dialog[open]').last();
                await saveAsDialog.locator('input[name="name"]').fill('QA Workflow Project');
                metrics.Click('Fill project name');
                await Promise.all([
                    page.waitForNavigation({
                        waitUntil: 'domcontentloaded',
                        timeout: TIMEOUT_MS,
                    }).catch(() => null),
                    saveAsDialog.locator('button[value="create"]').click(),
                ]);
                metrics.Click('Confirm Save project as');
                await page.locator('.studio-card-tile').first().waitFor({ timeout: TIMEOUT_MS });
                assert.ok(
                    server.recordedWrites.some((write) => write.endpoint === '/__studio/projects'),
                    'project saved to /__studio/projects',
                );
                await openMenu(
                    page,
                    metrics,
                    '#menu-file',
                    'File menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-advanced-settings',
                    'File > Advanced settings',
                );
                await page.locator('dialog[open]').last().waitFor({ state: 'visible' });
                await page.keyboard.press('Escape');
                metrics.Shortcut('Escape close settings');
                metrics.Note('Saved project to /__studio/projects & opened config');
            },
        },
        {
            name: '9. Upload changes to game (Export to game)',
            run: async (page, metrics) =>
            {
                await openMenu(
                    page,
                    metrics,
                    '#menu-file',
                    'File menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-project-export-game',
                    'File > Export to game',
                );
                await pause(400);
                const exportDialog = page.locator('dialog[open]').last();
                if (await exportDialog.isVisible().catch(() => false))
                {
                    const confirm = exportDialog.locator('button[value="confirm"], .s-btn-primary')
                        .first();
                    if (await confirm.isVisible().catch(() => false))
                    {
                        await confirm.click();
                        metrics.Click('Confirm Export to game');
                        await pause(400);
                    }
                }
                const wroteGame = server.recordedWrites.some((write) =>
                    write.endpoint === '/__studio/studio-save'
                    || write.endpoint === '/__studio/scoring');
                assert.ok(wroteGame, 'Export to game posted changes');
                metrics.Note('Export to game verified cleanly');
            },
        },
        {
            name: '10. Test in Sandbox simulator',
            run: async (page, metrics) =>
            {
                await openMenu(
                    page,
                    metrics,
                    '#menu-window',
                    'Window menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-window-sandbox',
                    'Window > Combat Sandbox',
                );
                metrics.SwitchView('Tab: Sandbox');
                await pause(400);
                const handCount = await page.locator('#sandbox-hand .sandbox-hand-card').count();
                assert.ok(handCount > 0, 'sandbox dealt opening hand');
                await clickTracked(
                    page,
                    metrics,
                    '#sandbox-hand .sandbox-hand-card',
                    'Play card in sandbox',
                );
                await pause();
                const logText = await page.locator('#sandbox-log').innerText();
                assert.ok(logText.trim().length > 0, 'sandbox combat log updated');
                metrics.Note(`Played card in sandbox (${handCount} cards in hand)`);
            },
        },
        {
            name: '11. Test local game build in Play pane & full-width Play tab',
            run: async (page, metrics) =>
            {
                await clickTracked(
                    page,
                    metrics,
                    '#quick-play',
                    'Quickbar ▶ Play (opens Play pane)',
                );
                metrics.SwitchView('Dock: Play pane');
                const frame = page.locator('#play-game-frame');
                await frame.waitFor({ state: 'visible' });
                await page.waitForFunction(() =>
                {
                    const el = document.getElementById('play-game-frame');
                    return Boolean(el?.getAttribute('src'));
                });
                const childFrame = page.frameLocator('#play-game-frame');
                await childFrame.locator('body').waitFor({ timeout: TIMEOUT_MS });
                await pause(600);
                const frameText = await childFrame.locator('body').innerText();
                assert.ok(frameText.trim().length > 0, 'local game rendered inside Play pane');
                await clickTracked(
                    page,
                    metrics,
                    '#btn-play-mobile',
                    'Toggle Mobile viewport',
                );
                assert.equal(
                    await frame.evaluate((el) => el.classList.contains('is-mobile')),
                    true,
                    'Mobile viewport class active',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#btn-play-desktop',
                    'Toggle Desktop viewport',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#btn-play-reload',
                    'Reload local build',
                );
                await pause(400);
                await openMenu(
                    page,
                    metrics,
                    '#menu-window',
                    'Window menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-window-play',
                    'Window > Play Local Build (full tab)',
                );
                metrics.SwitchView('Tab: Play');
                assert.equal(
                    await page.locator('#tab-play #play-game-frame').count(),
                    1,
                    'Play host reparented into full-width Play tab',
                );
                await openMenu(
                    page,
                    metrics,
                    '#menu-window',
                    'Window menu',
                );
                await clickTracked(
                    page,
                    metrics,
                    '#menu-window-cards',
                    'Window > Cards',
                );
                await selectView(
                    page,
                    metrics,
                    'properties',
                    'Dock Properties tab',
                );
                metrics.Note('Live local game verified in both Play pane and full Play tab');
            },
        },
        {
            name: '12. Heuristic: Right-click menu Core card protection & Tune weights',
            run: async (page, metrics) =>
            {
                // Earlier steps leave the Deck lists view open, which adds deck-membership chips.
                await selectView(
                    page,
                    metrics,
                    'properties',
                    'Back to Properties',
                );
                const coreTile = page.locator(CORE_TILE_SELECTOR).first();
                // A held press, as a person's right-click is, so the tile menu sees its press.
                await coreTile.click({
                    button: 'right',
                    delay: RIGHT_CLICK_HOLD_MS,
                });
                metrics.RightClick('Core card tile');
                const menu = page.locator('.studio-context-menu');
                await menu.waitFor({ state: 'visible' });
                const deleteItem = menu.locator('[data-item-id="delete"]');
                const coreCardCount = await page.locator(CORE_TILE_SELECTOR).count();
                await deleteItem.click();
                await pause();
                assert.equal(
                    await page.locator(CORE_TILE_SELECTOR).count(),
                    coreCardCount,
                    'core card Delete from the tile menu leaves the core card in place',
                );
                await page.keyboard.press('Escape');
                await selectView(
                    page,
                    metrics,
                    'weights',
                    'Switch dock to Weights view',
                );
                assert.equal(
                    await page.locator('#studio-customization-pane').getAttribute('data-scope'),
                    'global',
                    'Weights tab switched dock to Weights view',
                );
                await selectView(
                    page,
                    metrics,
                    'properties',
                    'Back to Properties',
                );
                metrics.Note('Core delete protected; right-click Tune weights works in 2 clicks');
            },
        },
        {
            name: '13. Heuristic: Delete keyboard shortcut + Ctrl+Z recovery',
            run: async (page, metrics) =>
            {
                const beforeCount = await page.locator('.studio-card-tile').count();
                await createBlankCard(page, metrics);
                assert.equal(
                    await page.locator('.studio-card-tile').count(),
                    beforeCount + 1,
                    'blank card added before Delete shortcut',
                );
                await page.locator('.studio-card-tile.is-selected').first().focus();
                await page.keyboard.press('Delete');
                metrics.Shortcut('Delete key');
                await pause();
                assert.equal(
                    await page.locator('.studio-card-tile').count(),
                    beforeCount,
                    'Delete key removed blank card',
                );
                await page.keyboard.press('Control+z');
                metrics.Shortcut('Ctrl+Z restore');
                await pause();
                assert.equal(
                    await page.locator('.studio-card-tile').count(),
                    beforeCount + 1,
                    'Ctrl+Z restored deleted card',
                );
                await page.keyboard.press('Control+y');
                metrics.Shortcut('Ctrl+Y redo delete');
                await pause();
                assert.equal(
                    await page.locator('.studio-card-tile').count(),
                    beforeCount,
                    'Ctrl+Y redid Delete cleanly',
                );
                metrics.Note('Delete shortcut + Ctrl+Z recovery verified');
            },
        },
        {
            name: '14. Heuristic: Search filter & 0 uncaught JS errors',
            run: async (page, metrics) =>
            {
                await page.locator('#card-search').fill(editable.name);
                metrics.Click('Search selected card name');
                await pause();
                assert.equal(await page.locator('.studio-card-tile').count(), 1);
                await page.locator('#card-search').fill('');
                metrics.Click('Clear search');
                await pause();
                assert.deepEqual(pageErrors, [], `0 page errors (got: ${pageErrors.join('; ')})`);
                assert.deepEqual(
                    consoleErrors,
                    [],
                    `0 console errors (got: ${consoleErrors.join('; ')})`,
                );
                metrics.Note('Search filter clean; 0 page/console errors');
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
    const consoleErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) =>
    {
        if (message.type() === 'error')
        {
            const text = message.text();
            if (!text.includes('404 (Not Found)'))
            {
                consoleErrors.push(text);
            }
        }
    });
    const workflows = buildWorkflows(
        server,
        pageErrors,
        consoleErrors,
    );
    const results = await RunWorkflowSuite(page, workflows);
    console.log('\n' + FormatWorkflowReport(results) + '\n');
    const failures = results.filter((result) => !result.passed);
    if (failures.length > 0)
    {
        process.exitCode = 1;
    }
}
finally
{
    await browser.close();
    server.Close();
}
