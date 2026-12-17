// PLAYWRIGHT_MODULE=/path/to/playwright node tests/flow-order-list.browser.mjs
// The Flow group's Order list: dragging the Reminder row above the Effect row with the real mouse
// reorders the lines on the card face, and Ctrl+Z puts them back.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/flow-order-list-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, modules, selectors, kinds, rows, titles } = cases;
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
        state.cards[0].textTemplate = names.cardText;
        state.selectedCardId = state.cards[0].id;
        const host = await import(names.modules.host);
        (await import(names.modules.reveal)).RevealRulesPane();
        await host.ShowGameRulesSection(names.sectionId);
        (await import(names.modules.views)).SyncAllViews();
    }, { modules, cardText: cases.cardText, sectionId: cases.sectionId });
    await page.waitForTimeout(cases.settleMs);
}

// Selecting the text box is set up through the module; the drag under test is a real mouse.
function selectTextBox(page)
{
    return page.evaluate(async (names) =>
    {
        const selection = await import(names.modules.selection);
        const face = [...document.querySelectorAll(names.selectors.face)].find((candidate) =>
            candidate.getBoundingClientRect().width > 0
            && candidate.querySelector(names.selectors.line));
        const box = selection.PartsOnFace(face).find((item) => item.entry.partId === names.boxPartId);
        selection.ApplyFaceSelection([box.entry], names.selectMode);
    }, { modules, selectors, boxPartId: cases.boxPartId, selectMode: cases.selectMode })
        .then(() => page.waitForTimeout(cases.settleMs));
}

function faceOrder(page)
{
    return page.evaluate((names) => [...document.querySelectorAll(names.selectors.line)]
        .map((line) => [line.dataset.faceKind, line.getBoundingClientRect()])
        .filter(([, rect]) => rect.width > 0)
        .sort((first, second) => first[1].top - second[1].top)
        .map(([kind]) => kind), { selectors });
}

const rowOf = (page, id) => page.locator(selectors.rowTemplate.replace(cases.idToken, id));

async function dragReminderAboveEffect(page)
{
    await page.locator(selectors.list).scrollIntoViewIfNeeded();
    const from = await rowOf(page, rows.reminder).boundingBox();
    const to = await rowOf(page, rows.effect).boundingBox();
    const middle = from.y + from.height / cases.halfDivisor;
    await page.mouse.move(from.x + cases.dragLeftPx, middle);
    await page.mouse.down();
    await page.mouse.move(from.x + cases.dragLeftPx, middle - cases.dragNudgePx, { steps: cases.nudgeSteps });
    await page.mouse.move(to.x + cases.dragLeftPx, to.y + cases.dragTopPx, { steps: cases.dragSteps });
    await page.mouse.up();
    await page.waitForTimeout(cases.settleMs);
}

try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    const errors = [];
    page.on(cases.errorEvent, (error) => errors.push(error.message));
    await open(page);
    await selectTextBox(page);
    const start = await faceOrder(page);
    assert.ok(start.includes(kinds.reminder), titles.drag);

    await dragReminderAboveEffect(page);
    const dragged = await faceOrder(page);
    assert.equal(dragged[0], kinds.reminder, titles.drag);

    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    assert.deepEqual(await faceOrder(page), start, titles.undo);
    assert.deepEqual(errors, [], titles.errors);
    console.log(cases.summary);
}
catch (error)
{
    console.error(error);
    process.exitCode = 1;
}
finally
{
    await browser.close();
    await server?.close?.();
    process.exit();
}
