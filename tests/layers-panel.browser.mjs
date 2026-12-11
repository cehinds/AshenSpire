// PLAYWRIGHT_MODULE=/path/to/playwright node tests/layers-panel.browser.mjs
// The Layers panel: eye, solo, reorder, lock, opacity and blend each write to the config and
// undo as one step.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/layers-panel-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, modules, selectors, states, titles } = cases;
const { chromium } = createRequire(import.meta.url)(process.env[env.playwright] || cases.defaultPlaywright);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });

async function open(page)
{
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    await page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        state.selectedCardId = state.cards[0].id;
        const host = await import(names.modules.host);
        (await import(names.modules.reveal)).RevealRulesPane();
        await host.ShowGameRulesSection(names.sectionId);
    }, { modules, sectionId: cases.sectionId });
    await page.waitForSelector(selectors.row, { timeout: cases.waitRowMs });
}

function config(page)
{
    return page.evaluate(async (names) =>
    {
        const actions = await import(names.modules.actions);
        const data = await actions.LoadLayerData();
        const stateOf = (partId) => data.root.views.map((view) => view.parts?.[partId] ?? null);
        const part = (id) => data.root.parts.find((candidate) => candidate.id === id);
        return {
            effect: stateOf(names.partId),
            title: stateOf(names.otherPartId),
            z: data.root.parts.map((candidate) => candidate.z ?? null),
            opacity: part(names.partId).opacity,
            blend: part(names.partId).blend,
            locked: data.lockRoot.locked,
        };
    }, { modules, partId: cases.partId, otherPartId: cases.otherPartId });
}

function undo(page)
{
    return page.evaluate(async (names) => (await import(names.modules.history)).UndoLast(), { modules })
        .then(() => page.waitForTimeout(cases.settleMs));
}

const row = (page, name) => page.locator(selectors.row, { hasText: name }).first();
const settle = (page) => page.waitForTimeout(cases.settleMs);
const allEqual = (list, value) => list.every((entry) => entry === value);

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    await open(page);
    const start = await config(page);

    const errors = [];
    page.on(cases.errorEvent, (error) => errors.push(error.message));
    await row(page, cases.menuRowName).click({ button: cases.rightButton });
    await settle(page);
    assert.ok(await page.locator(cases.menuSelector).getByText(cases.selectLayerWord).count(), titles.menu);
    assert.deepEqual(errors, [], titles.menu);
    await page.keyboard.press(cases.escapeKey);

    await row(page, cases.rowName).locator(selectors.eye).click({ force: true });
    await settle(page);
    assert.ok(allEqual((await config(page)).effect, states.hide), titles.eye);
    await undo(page);
    assert.deepEqual((await config(page)).effect, start.effect, titles.eye);

    await row(page, cases.rowName).locator(selectors.eye).click({
        force: true,
        modifiers: [cases.modifier],
    });
    await settle(page);
    const soloed = await config(page);
    assert.ok(allEqual(soloed.effect, states.show) && allEqual(soloed.title, states.hide), titles.solo);
    await row(page, cases.rowName).locator(selectors.eye).click({
        force: true,
        modifiers: [cases.modifier],
    });
    await settle(page);
    assert.deepEqual((await config(page)).title, start.title, titles.solo);

    await row(page, cases.rowName).click();
    await page.locator(selectors.panel).press(cases.shortcut);
    await settle(page);
    const moved = await config(page);
    assert.notDeepEqual(moved.z, start.z, titles.z);
    await undo(page);
    assert.deepEqual((await config(page)).z, start.z, titles.z);

    await row(page, cases.dragRowName).dragTo(row(page, cases.dragTargetName));
    await settle(page);
    assert.notDeepEqual((await config(page)).z, start.z, titles.drag);
    await undo(page);
    assert.deepEqual((await config(page)).z, start.z, titles.drag);

    await row(page, cases.lockRowName).locator(selectors.lock).click({ force: true });
    await settle(page);
    assert.ok((await config(page)).locked.includes(cases.lockPartId), titles.lock);
    await row(page, cases.lockRowName).click();
    const selected = await page.evaluate(async (names) =>
        (await import(names.modules.selection)).SelectedFaceParts().length, { modules });
    assert.equal(selected, 0, titles.lock);
    await undo(page);
    assert.deepEqual((await config(page)).locked, start.locked, titles.lock);

    await row(page, cases.rowName).click();
    await page.locator(selectors.footerSelect).selectOption(cases.blend);
    await settle(page);
    assert.equal((await config(page)).blend, cases.blend, titles.style);
    await undo(page);
    assert.equal((await config(page)).blend, start.blend, titles.style);
    const box = page.locator(selectors.footerNumber).first();
    await box.fill(cases.opacityText);
    await box.press(cases.blurKey);
    await settle(page);
    assert.equal((await config(page)).opacity, cases.opacityValue, titles.style);
    await undo(page);
    assert.equal((await config(page)).opacity, start.opacity, titles.style);
    console.log(cases.summary);
}
finally
{
    await browser.close();
    await server?.close?.();
}
