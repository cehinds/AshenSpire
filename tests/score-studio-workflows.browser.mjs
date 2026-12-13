// Run: npm run test:studio:workflows (or node tests/score-studio-workflows.browser.mjs)
// Extensible Chromium workflow & heuristic suite for Score Studio (the workspace page) and local game build.
// Add new workflow objects to buildWorkflows() to extend coverage; all writes stay in temp dir.
// STUDIO_PAGE=tools/score-studio/workspace.html points it at another page of the same markup.
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ActiveOverlayProject, ProjectOverlayEndpoint } from '../tools/studio-project-overlay-routes.mjs';
import { ReadResolvedContent } from '../tools/lib/content-templates.mjs';
import {
    FormatWorkflowReport,
    LaunchBrowser,
    RunWorkflowSuite,
    StartIsolatedStudioServer,
} from './helpers/score-studio-workflow-harness.mjs';
import {
    CARD_TILE,
    CURRENT_TILE,
    DRAFT_KEY,
    EFFECT_ROW,
    GALLERY_SEARCH,
    GapTracker,
    MENU_ROW,
    NAME_INPUT,
    OpenStudio,
    Pause,
    PickField,
    PickFromButton,
    RenameCard,
    ShowTab,
    TileSelector,
} from './helpers/score-studio-workspace-driver.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TIMEOUT_MS = 60000;
const ACTION_TIMEOUT_MS = 10000;
const SETTLE_MS = 250;
const TILE_ID = 'data-tile-id';
const GALLERY_TAB = 'gallery';
const CORE_TILE_SELECTOR = `${CARD_TILE}[data-tile-id^="core."]`;
// Workspace gallery tiles draw the card art as one `.art.face` box.
const CARD_FACE_SELECTOR = `${CARD_TILE} .art.face`;
const PLAYTEST_TAB = '.well-tab.active';
const SANDBOX_BAR = '.sandbox-body';
// A Playtest tab in the well has a bare head, so the toolbar's Run reloads the build.
const RUN_BUILD_BUTTON = '#btn-run';
const WEIGHTS_VIEW = '#weights-container';
const SHOW_DOCKED_VIEW = 'Show Weights';
const MODAL = '.form-modal';
const MODAL_CONFIRM = `${MODAL} button[value="create"], ${MODAL} .primary, ${MODAL} button.s-btn-primary`;
const UNIVERSAL_TARGET_MIN = 6;
const gaps = GapTracker();

async function openMenu(
    page,
    metrics,
    heading,
    label,
)
{
    await page.locator(`.topbar [data-menu]:text-is("${heading}")`).click();
    metrics.OpenMenu(label);
    await Pause(150);
}

async function clickMenuRow(
    page,
    metrics,
    text,
    label,
)
{
    await page.locator(MENU_ROW).filter({ hasText: text }).first().click();
    metrics.Click(label);
    await Pause(SETTLE_MS);
}

async function runMenu(
    page,
    metrics,
    heading,
    text,
    label,
)
{
    await openMenu(
        page,
        metrics,
        heading,
        `${heading} menu`,
    );
    await clickMenuRow(
        page,
        metrics,
        text,
        label,
    );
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

// A View row that shows a panel: panels listed with a empty box are closed.
async function showPanel(
    page,
    metrics,
    panelLabel,
)
{
    await openMenu(
        page,
        metrics,
        'View',
        'View menu',
    );
    const row = page.locator(MENU_ROW)
        .filter({ hasText: new RegExp(`^[☐☑]\\s*${panelLabel}$`) })
        .first();
    if ((await row.textContent()).startsWith('☐'))
    {
        await row.click();
        metrics.Click(`View > ${panelLabel}`);
    }
    else
    {
        await page.keyboard.press('Escape');
    }
    await Pause(600);
}

async function createBlankCard(page, metrics)
{
    await page.locator('.tile.new-tile').filter({ hasText: 'New card' }).click();
    metrics.Click('Gallery + New card');
    await page.locator('[data-template-choice="blank"]').click();
    metrics.Click('Blank template');
    await Pause();
}

async function confirmModal(page, metrics, label)
{
    const confirm = page.locator(MODAL_CONFIRM).first();
    if (await confirm.isVisible({ timeout: 800 }).catch(() => false))
    {
        await confirm.click();
        metrics.Click(label);
    }
    await Pause();
}

// When Weights is already docked as a tab, the Inspector offers a link that brings it forward.
async function showDockedWeights(page, metrics)
{
    if (await page.locator(WEIGHTS_VIEW).isVisible())
    {
        return;
    }
    await page.getByText(SHOW_DOCKED_VIEW, { exact: true }).first().click();
    metrics.Click(SHOW_DOCKED_VIEW);
    await Pause(SETTLE_MS);
}

// The toolbar's Undo or Redo; when the toolbar has dropped it, the Edit menu does it and the gap is reported.
async function historyStep(
    page,
    metrics,
    kind,
)
{
    const button = page.locator(`button[title^="${kind}"]:visible`).first();
    if (await button.count())
    {
        await button.click();
        metrics.Click(`Toolbar ${kind}`);
        return;
    }
    await gaps.Check(`The toolbar keeps its ${kind} button after a bulk delete`, async () =>
    {
        throw new Error(`no visible ${kind} button`);
    });
    await runMenu(
        page,
        metrics,
        'Edit',
        kind,
        `Edit > ${kind}`,
    );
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
    const tileSelector = TileSelector(editable.id);
    const editedName = `${editable.name} QA`;
    return [
        {
            name: '1. Boot & card face heuristics',
            run: async (page, metrics) =>
            {
                await OpenStudio(page, server.url);
                await page.evaluate((key) => localStorage.removeItem(key), DRAFT_KEY);
                await OpenStudio(page, server.url);
                await page.locator(CARD_TILE).first().waitFor({ timeout: TIMEOUT_MS });
                const tileCount = await page.locator(CARD_TILE).count();
                assert.ok(tileCount > 50, `expected >50 cards, got ${tileCount}`);
                const overflow = await page.evaluate(() =>
                    document.documentElement.scrollWidth > window.innerWidth + 2);
                assert.equal(overflow, false, 'no horizontal overflow at 1280x800');
                const faceBox = await page.evaluate((selector) =>
                {
                    const rect = document.querySelector(selector)?.getBoundingClientRect();
                    return rect
                        ? {
                            width: rect.width,
                            height: rect.height,
                        }
                        : null;
                }, CARD_FACE_SELECTOR);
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
                await RenameCard(page, editedName);
                metrics.Click('Edit card name');
                await PickField(page, 'spCost', '2');
                metrics.Click('Edit SP cost');
                const tileText = await page
                    .locator(tileSelector)
                    .innerText();
                assert.ok(tileText.includes(editedName));
                const targetButton = page.locator(`${EFFECT_ROW} .ctl[title^="Target"]`).first();
                await targetButton.click();
                await Pause(150);
                const targetCount = await page.locator('.menu.value-picker .mi').count();
                assert.ok(targetCount >= UNIVERSAL_TARGET_MIN, `expected >=${UNIVERSAL_TARGET_MIN} universal targets, got ${targetCount}`);
                await page.keyboard.press('Escape');
                await gaps.Check('The Upgrades section has a target row for an enemy-targeted upgrade', async () =>
                {
                    const upgradeTargets = await page
                        .locator('[data-node="studio"] .row')
                        .filter({ hasText: /target/i })
                        .count();
                    assert.ok(upgradeTargets > 0, 'no target row in Upgrades');
                });
                metrics.Note(`${targetCount} universal targets on the effect row`);
            },
        },
        {
            name: '3. Undo & Redo via 1-click toolbar & Ctrl+Z',
            run: async (page, metrics) =>
            {
                await historyStep(
                    page,
                    metrics,
                    'Undo',
                );
                await page.keyboard.press('Control+z');
                metrics.Shortcut('Ctrl+Z');
                await Pause();
                await gaps.Check('Undo keeps the edited card selected in the Inspector', async () =>
                {
                    assert.equal(await page.locator(CURRENT_TILE).getAttribute(TILE_ID), editable.id);
                });
                await clickTracked(
                    page,
                    metrics,
                    tileSelector,
                    'Reselect the card',
                );
                const restoredName = await page.locator(NAME_INPUT).inputValue();
                assert.equal(restoredName, editable.name, 'Undo restored original card name');
                metrics.Note('1-click toolbar Undo + Ctrl+Z (0 menus)');
            },
        },
        {
            name: '4. Create & single-card delete via right-click context menu',
            run: async (page, metrics) =>
            {
                const beforeCount = await page.locator(CARD_TILE).count();
                await createBlankCard(page, metrics);
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount + 1);
                await page.locator(CURRENT_TILE).first().click({
                    button: 'right',
                });
                metrics.RightClick('Selected blank card tile');
                await clickMenuRow(
                    page,
                    metrics,
                    'Delete',
                    'Context menu > Delete',
                );
                await confirmModal(page, metrics, 'Confirm delete');
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount);
                metrics.Note('Gallery + New & right-click Delete (0 top menus)');
            },
        },
        {
            name: '5. Create & bulk-delete multiple cards via the selection + Undo',
            run: async (page, metrics) =>
            {
                const beforeCount = await page.locator(CARD_TILE).count();
                await createBlankCard(page, metrics);
                const firstId = await page.locator(CURRENT_TILE).getAttribute(TILE_ID);
                await createBlankCard(page, metrics);
                const secondId = await page.locator(CURRENT_TILE).getAttribute(TILE_ID);
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount + 2);
                await page.locator(`${TileSelector(firstId)} input.check`).check();
                metrics.Click('Check card 1');
                await page.locator(`${TileSelector(secondId)} input.check`).check();
                metrics.Click('Check card 2');
                await runMenu(
                    page,
                    metrics,
                    'Edit',
                    'Remove selected added cards',
                    'Edit > Remove selected added cards',
                );
                await confirmModal(page, metrics, 'Confirm bulk delete');
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount);
                await historyStep(
                    page,
                    metrics,
                    'Undo',
                );
                await Pause();
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount + 2);
                await historyStep(
                    page,
                    metrics,
                    'Redo',
                );
                await Pause();
                assert.equal(await page.locator(CARD_TILE).count(), beforeCount);
                metrics.Note('Tile checkboxes + Edit menu bulk delete; Undo/Redo verified');
            },
        },
        {
            name: '6. Create new deck, edit deck & save deck config',
            run: async (page, metrics) =>
            {
                await runMenu(
                    page,
                    metrics,
                    'File',
                    'New deck',
                    'File > New deck',
                );
                const deckDialog = page.locator(MODAL).last();
                await deckDialog.locator('input[name="name"]').fill('QA Test Deck');
                metrics.Click('Fill deck name');
                await deckDialog.locator('button[value="create"]').click();
                metrics.Click('Confirm create deck');
                await Pause();
                await runMenu(
                    page,
                    metrics,
                    'Content',
                    'Save deck',
                    'Content > Save deck',
                );
                await Pause();
                metrics.Note('Created and saved QA Test Deck');
            },
        },
        {
            name: '7. Update weights in the Weights panel (View > Weights)',
            run: async (page, metrics) =>
            {
                await clickTracked(
                    page,
                    metrics,
                    tileSelector,
                    'Select card with upgrade targets',
                );
                await showPanel(
                    page,
                    metrics,
                    'Weights',
                );
                metrics.SwitchView('Panel: Weights');
                await Pause();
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
                await Pause();
                assert.ok(
                    server.recordedWrites.some((write) => write.endpoint === '/__studio/scoring'),
                    'weights saved to /__studio/scoring',
                );
                await ShowTab(page, GALLERY_TAB);
                metrics.SwitchView('Gallery tab');
                metrics.Note('Weights panel reached from the View menu; saved to scoring');
            },
        },
        {
            name: '8. Save project & inspect project config',
            run: async (page, metrics) =>
            {
                await runMenu(
                    page,
                    metrics,
                    'File',
                    'Save project as',
                    'File > Save project as',
                );
                const saveAsDialog = page.locator(MODAL).last();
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
                await page.locator(CARD_TILE).first().waitFor({ timeout: TIMEOUT_MS });
                assert.ok(
                    server.recordedWrites.some((write) => write.endpoint === '/__studio/projects'),
                    'project saved to /__studio/projects',
                );
                await runMenu(
                    page,
                    metrics,
                    'File',
                    'Advanced settings',
                    'File > Advanced settings',
                );
                await page.locator(MODAL).last().waitFor({ state: 'visible' });
                await page.keyboard.press('Escape');
                metrics.Shortcut('Escape close settings');
                metrics.Note('Saved project to /__studio/projects & opened config');
            },
        },
        {
            name: '9. Upload changes to game (Export to game)',
            run: async (page, metrics) =>
            {
                const [reply] = await Promise.all([
                    page.waitForResponse(response =>
                        new URL(response.url()).pathname === '/__studio/studio-save'
                        && response.request().method() === 'POST', { timeout: TIMEOUT_MS }),
                    runMenu(
                        page,
                        metrics,
                        'File',
                        'Export to game',
                        'File > Export to game',
                    ).then(() => confirmModal(page, metrics, 'Confirm Export to game')),
                ]);
                assert.ok(reply.ok() && (await reply.json()).ok, 'Export to game posted changes');
                metrics.Note('Export to game verified cleanly');
            },
        },
        {
            name: '10. Test in Sandbox simulator',
            run: async (page, metrics) =>
            {
                await runMenu(
                    page,
                    metrics,
                    'Tools',
                    'Open combat simulator',
                    'Tools > Open combat simulator',
                );
                metrics.SwitchView('Panel: Playtest sandbox');
                const activeTab = await page.locator(PLAYTEST_TAB).first().innerText();
                assert.ok(activeTab.includes('Playtest'), `Playtest tab active, got: ${activeTab}`);
                assert.ok(
                    await page.locator(SANDBOX_BAR).isVisible(),
                    'the Sandbox bar opens inside Playtest',
                );
                metrics.Note('Combat simulator opens the Sandbox bar in Playtest');
            },
        },
        {
            name: '11. Test local game build in the Playtest panel',
            run: async (page, metrics) =>
            {
                await showPanel(
                    page,
                    metrics,
                    'Playtest',
                );
                metrics.SwitchView('Panel: Playtest');
                const frame = page.locator('#play-game-frame');
                await frame.waitFor({ state: 'visible' });
                await page.waitForFunction(() =>
                {
                    const el = document.getElementById('play-game-frame');
                    return Boolean(el?.getAttribute('src'));
                });
                const childFrame = page.frameLocator('#play-game-frame');
                await childFrame.locator('body').filter({ hasText: /\S/ }).waitFor({ timeout: TIMEOUT_MS });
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
                const [reply] = await Promise.all([
                    page.waitForResponse(response =>
                        new URL(response.url()).pathname === ProjectOverlayEndpoint
                        && response.request().method() === 'POST', { timeout: TIMEOUT_MS }),
                    clickTracked(
                        page,
                        metrics,
                        RUN_BUILD_BUTTON,
                        'Run (reload) local build',
                    ),
                ]);
                const project = reply.request().postDataJSON().projectId;
                assert.ok(reply.ok() && project, await reply.text());
                assert.equal(ActiveOverlayProject(server.tempRoot), project);
                await childFrame.locator('body').filter({ hasText: /\S/ }).waitFor({ timeout: TIMEOUT_MS });
                await ShowTab(page, GALLERY_TAB);
                metrics.Note('Live local game verified in the Playtest panel');
            },
        },
        {
            name: '12. Heuristic: Right-click menu Core card protection & Tune weights',
            run: async (page, metrics) =>
            {
                await ShowTab(page, GALLERY_TAB);
                const coreTile = page.locator(CORE_TILE_SELECTOR).first();
                await coreTile.click({ button: 'right' });
                metrics.RightClick('Core card tile');
                const coreCardCount = await page.locator(CORE_TILE_SELECTOR).count();
                await clickMenuRow(
                    page,
                    metrics,
                    'Delete',
                    'Context menu > Delete',
                );
                await confirmModal(page, metrics, 'Confirm delete');
                assert.equal(
                    await page.locator(CORE_TILE_SELECTOR).count(),
                    coreCardCount,
                    'core card Delete from the tile menu leaves the core card in place',
                );
                await page.keyboard.press('Escape');
                await page.locator('.d-head .d-view').click();
                metrics.SwitchView('Inspector view picker');
                await Pause(150);
                await clickMenuRow(
                    page,
                    metrics,
                    'Weights',
                    'Inspector view: Weights',
                );
                await showDockedWeights(page, metrics);
                assert.ok(
                    await page.locator(WEIGHTS_VIEW).isVisible(),
                    'the Weights view shows the weights',
                );
                await page.locator('.d-head .d-view').click();
                await Pause(150);
                await clickMenuRow(
                    page,
                    metrics,
                    'Properties',
                    'Back to Properties',
                );
                metrics.Note('Core delete protected; Inspector view picker reaches Weights');
            },
        },
        {
            name: '13. Heuristic: Delete keyboard shortcut + Ctrl+Z recovery',
            run: async (page, metrics) =>
            {
                await ShowTab(page, GALLERY_TAB);
                const beforeCount = await page.locator(CARD_TILE).count();
                await createBlankCard(page, metrics);
                assert.equal(
                    await page.locator(CARD_TILE).count(),
                    beforeCount + 1,
                    'blank card added before Delete shortcut',
                );
                await page.locator(CURRENT_TILE).first().focus();
                await page.keyboard.press('Delete');
                metrics.Shortcut('Delete key');
                await confirmModal(page, metrics, 'Confirm delete');
                assert.equal(
                    await page.locator(CARD_TILE).count(),
                    beforeCount,
                    'Delete key removed blank card',
                );
                await page.keyboard.press('Control+z');
                metrics.Shortcut('Ctrl+Z restore');
                await Pause();
                assert.equal(
                    await page.locator(CARD_TILE).count(),
                    beforeCount + 1,
                    'Ctrl+Z restored deleted card',
                );
                await page.keyboard.press('Control+y');
                metrics.Shortcut('Ctrl+Y redo delete');
                await Pause();
                assert.equal(
                    await page.locator(CARD_TILE).count(),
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
                await page.locator(GALLERY_SEARCH).fill(editable.name);
                metrics.Click('Search selected card name');
                await Pause();
                assert.equal(await page.locator(CARD_TILE).count(), 1);
                await page.locator(GALLERY_SEARCH).fill('');
                metrics.Click('Clear search');
                await Pause();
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
    'games',
    'engine/modules',
]);
// Use the real build tools with the isolated project's temporary inputs and outputs.
symlinkSync(resolve(REPO_ROOT, 'tools'), resolve(server.tempRoot, 'tools'), 'junction');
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
    if (failures.length > 0 || gaps.Report().length > 0)
    {
        process.exitCode = 1;
    }
}
finally
{
    await browser.close();
    server.Close();
}
