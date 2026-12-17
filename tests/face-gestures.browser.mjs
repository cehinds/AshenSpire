// PLAYWRIGHT_MODULE=/path/to/playwright node tests/face-gestures.browser.mjs
// Real mouse clicks and drags on the Rules text box, the title, a footer mark and a group of two
// parts in the Card preview: a move changes the position and not the size, a resize changes the
// size, both persist, Ctrl+Z restores, no errors.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/face-gestures-browser.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, selectors, messages } = cases;
const { chromium } = createRequire(import.meta.url)(
    process.env[env.playwright] || cases.defaultPlaywright,
);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });
const errors = [];

function Fill(template, values)
{
    return template.replace(new RegExp(cases.tokenPattern, cases.tokenFlags), (whole, key) => values[key]);
}

const centreOf = (rect) => ({
    x: rect.left + rect.width / cases.halfDivisor,
    y: rect.top + rect.height / cases.halfDivisor,
});

const show = (rect) => [rect.left, rect.top, rect.width, rect.height]
    .map((value) => value.toFixed(1))
    .join(cases.listSeparator);

const same = (first, second) => Object.keys(first)
    .every((key) => Math.abs(first[key] - second[key]) <= cases.samePx);

const rectOf = (page, selector) => page.evaluate((query) =>
{
    const { left, top, width, height } = document.querySelector(query).getBoundingClientRect();
    return { left, top, width, height };
}, selector);

async function openRules(page)
{
    await page.goto(new URL(cases.startPath, base).href);
    await page.waitForTimeout(cases.bootWaitMs);
    await page.evaluate(async (names) =>
    {
        const { state } = await import(names.modules.state);
        state.selectedCardId = state.cards[0].id;
        (await import(names.modules.reveal)).RevealRulesPane();
        await (await import(names.modules.host)).ShowGameRulesSection(names.sectionId);
    }, cases);
    await page.waitForTimeout(cases.settleMs);
}

async function clickBox(page)
{
    const box = await rectOf(page, selectors.layer);
    const point = centreOf(box);
    const reached = await page.evaluate(([x, y, face]) =>
    {
        return Boolean(document.elementFromPoint(x, y)?.closest(face));
    }, [point.x, point.y, selectors.face]);
    const covered = await page.locator(selectors.controlBox).count();
    assert.ok(reached || covered > 0, messages.blocked);
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(cases.settleMs);
    const handles = await page.locator(selectors.controlBox).count();
    assert.ok(handles > 0, messages.noHandles);
    await page.waitForFunction((query) =>
    {
        return document.querySelector(query)?.getBoundingClientRect().width > 0;
    }, selectors.area);
}

async function dragFrom(page, from, delta)
{
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + delta.x, from.y + delta.y, { steps: cases.moveSteps });
    await page.mouse.up();
    await page.waitForTimeout(cases.settleMs);
}

async function checkMove(page)
{
    const before = await rectOf(page, selectors.layer);
    const from = centreOf(before);
    await dragFrom(page, from, cases.moveDelta);
    const after = await rectOf(page, selectors.layer);
    const values = { before: show(before), after: show(after) };
    assert.ok(Math.abs(after.width - before.width) <= cases.samePx
        && Math.abs(after.height - before.height) <= cases.samePx, Fill(messages.moveSize, values));
    assert.ok(Math.abs(after.top - before.top) >= cases.minChangePx, Fill(messages.movePosition, values));
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    const undone = await rectOf(page, selectors.layer);
    assert.ok(same(before, undone), Fill(messages.undo, { expected: show(before), actual: show(undone) }));
}

async function checkResize(page)
{
    const before = await rectOf(page, selectors.layer);
    const handle = await rectOf(page, selectors.handle);
    const from = centreOf(handle);
    await dragFrom(page, from, cases.resizeDelta);
    const after = await rectOf(page, selectors.layer);
    const values = { before: show(before), after: show(after) };
    assert.ok(Math.abs(after.width - before.width) >= cases.minChangePx, Fill(messages.resizeSize, values));
    await page.waitForTimeout(cases.settleMs);
    const kept = await rectOf(page, selectors.layer);
    assert.ok(same(after, kept), Fill(messages.persist, { expected: show(after), actual: show(kept) }));
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    const undone = await rectOf(page, selectors.layer);
    assert.ok(same(before, undone), Fill(messages.undo, { expected: show(before), actual: show(undone) }));
}

async function selectPart(page, selector, keys = [])
{
    const point = centreOf(await rectOf(page, selector));
    await Promise.all(keys.map((key) => page.keyboard.down(key)));
    await page.mouse.click(point.x, point.y);
    await Promise.all(keys.map((key) => page.keyboard.up(key)));
    await page.waitForTimeout(cases.settleMs);
}

async function checkPartMove(page, item)
{
    const selector = selectors[item.selector];
    await selectPart(page, selector);
    assert.ok(await page.locator(selectors.controlBox).count() > 0, Fill(messages.partNoHandles, item));
    const before = await rectOf(page, selector);
    await dragFrom(page, centreOf(before), item.delta);
    const after = await rectOf(page, selector);
    const values = { name: item.name, before: show(before), after: show(after) };
    assert.ok(Math.abs(after.width - before.width) <= cases.samePx
        && Math.abs(after.height - before.height) <= cases.samePx, Fill(messages.partMoveSize, values));
    assert.ok(Math.abs(after.top - before.top) >= cases.minChangePx, Fill(messages.partMovePosition, values));
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    const undone = await rectOf(page, selector);
    assert.ok(same(before, undone), Fill(messages.undo, { expected: show(before), actual: show(undone) }));
}

async function checkGroupMove(page, item)
{
    const [first, ...others] = item.selectors.map((key) => selectors[key]);
    await selectPart(page, first);
    for (const selector of others)
    {
        await selectPart(page, selector, [cases.addKey]);
    }
    const before = await Promise.all(item.selectors.map((key) => rectOf(page, selectors[key])));
    await dragFrom(page, centreOf(await rectOf(page, selectors[item.dragFrom])), item.delta);
    const after = await Promise.all(item.selectors.map((key) => rectOf(page, selectors[key])));
    item.selectors.forEach((key, index) =>
    {
        const values = { name: item.name, part: key, before: show(before[index]), after: show(after[index]) };
        assert.ok(Math.abs(after[index].top - before[index].top) >= cases.minChangePx, Fill(messages.groupNotMoved, values));
        assert.ok(Math.abs(after[index].height - before[index].height) <= cases.samePx, Fill(messages.partMoveSize, values));
    });
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    for (const [index, key] of item.selectors.entries())
    {
        const undone = await rectOf(page, selectors[key]);
        assert.ok(same(before[index], undone), Fill(messages.groupUndo, {
            name: item.name,
            part: key,
            expected: show(before[index]),
            actual: show(undone),
        }));
    }
}

const faceOf = (page, selector) => page.evaluate(([query, faceSelector]) =>
{
    const { left, top, width } = document.querySelector(query).closest(faceSelector).getBoundingClientRect();
    return { left, top, width };
}, [selector, selectors.faceOf]);

const setSnap = (page, values) => page.evaluate(async ([path, settings]) =>
{
    (await import(path)).SetSnapSettings(settings);
}, [cases.textCase.engine, values]);

async function checkGridSnap(page, item)
{
    const selector = selectors[item.selector];
    await setSnap(page, { enabled: true, gridCqw: item.gridCqw });
    await selectPart(page, selector);
    await dragFrom(page, centreOf(await rectOf(page, selector)), item.delta);
    const [rect, face] = [await rectOf(page, selector), await faceOf(page, selector)];
    const unit = face.width / item.cqwPerFace;
    for (const [edge, value] of [
        [cases.gridEdges.horizontal, (rect.left - face.left) / unit],
        [cases.gridEdges.vertical, (rect.top - face.top) / unit],
    ])
    {
        const off = Math.abs(value - Math.round(value / item.gridCqw) * item.gridCqw);
        assert.ok(off <= item.tolerance, Fill(messages.gridOff, { edge, value: value.toFixed(cases.valueDigits), grid: item.gridCqw }));
    }
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    await setSnap(page, { enabled: false });
}

async function checkCornerScale(page, item)
{
    const selector = selectors[item.selector];
    await selectPart(page, selector);
    const before = await rectOf(page, selector);
    await dragFrom(page, centreOf(await rectOf(page, selectors.scaleHandle)), item.delta);
    const after = await rectOf(page, selector);
    const values = { before: show(before), after: show(after) };
    assert.ok(after.width - before.width >= cases.minChangePx, Fill(messages.scaleNone, values));
    assert.ok(same({ left: before.left, top: before.top }, { left: after.left, top: after.top }), Fill(messages.cornerDrift, values));
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    assert.ok(same(before, await rectOf(page, selector)), Fill(messages.undo, { expected: show(before), actual: show(await rectOf(page, selector)) }));
}

async function checkCostMove(page, item)
{
    const selector = selectors[item.selector];
    await selectPart(page, selector);
    const before = await rectOf(page, selector);
    await dragFrom(page, centreOf(before), item.delta);
    const after = await rectOf(page, selector);
    assert.ok(Math.abs(after.left - before.left) >= cases.minChangePx, Fill(messages.costMove, { before: show(before), after: show(after) }));
    await page.keyboard.press(cases.undoKey);
    await page.waitForTimeout(cases.settleMs);
    const undone = await rectOf(page, selector);
    assert.ok(same(before, undone), Fill(messages.undo, { expected: show(before), actual: show(undone) }));
}

async function useTextCard(page)
{
    const { textCase } = cases;
    await page.evaluate(async ({ text, modules }) =>
    {
        const { state } = await import(modules.state);
        state.cards[0].textTemplate = text;
        (await import(modules.views)).SyncAllViews();
    }, {
        text: textCase.cardText,
        modules: {
            state: cases.modules.state,
            views: textCase.views,
        },
    });
    await page.waitForTimeout(cases.textCardWaitMs);
}

const partHead = (page) => page.locator(selectors.partHead).first().innerText();

async function checkTextPanels(page)
{
    const { textCase } = cases;
    const point = centreOf(await rectOf(page, selectors.reminder));
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(cases.settleMs);
    assert.ok(await page.locator(selectors.orderList).count() > 0
        && (await partHead(page)).includes(textCase.boxPartLabel), messages.noBoxPanel);
    await page.mouse.dblclick(point.x, point.y);
    await page.waitForTimeout(cases.settleMs);
    assert.ok(await page.locator(selectors.orderList).count() === 0
        && (await partHead(page)).includes(textCase.linePartLabel), messages.noLinePanel);
    await page.mouse.click(point.x, point.y);
    await page.keyboard.press(cases.escapeKey);
    await page.waitForTimeout(cases.settleMs);
}

async function checkMenu(page)
{
    const point = centreOf(await rectOf(page, selectors.reminder));
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(cases.settleMs);
    await page.mouse.click(point.x, point.y, { button: cases.textCase.rightButton });
    await page.waitForTimeout(cases.settleMs);
    const menu = await page.locator(selectors.menu).first().innerText().catch(() => '');
    assert.ok(menu.includes(cases.textCase.selectItem), messages.noMenu);
    await page.keyboard.press(cases.escapeKey);
}

let code = 0;
try
{
    const context = await browser.newContext({
        viewport: cases.viewport,
        deviceScaleFactor: cases.deviceScaleFactor,
    });
    const page = await context.newPage();
    page.on(cases.errorEvent, (error) => errors.push(error.message));
    await openRules(page);
    await clickBox(page);
    await checkMove(page);
    await clickBox(page);
    await checkResize(page);
    for (const item of cases.partCases)
    {
        await checkPartMove(page, item);
    }
    await checkGroupMove(page, cases.groupCase);
    await checkGridSnap(page, cases.gridCase);
    await checkCornerScale(page, cases.scaleCase);
    await checkCostMove(page, cases.costCase);
    await useTextCard(page);
    await checkTextPanels(page);
    await checkMenu(page);
    assert.equal(errors.length, 0, Fill(messages.pageErrors, { errors: errors.join(cases.errorJoiner) }));
    console.log(messages.passed);
}
catch (error)
{
    console.error(error);
    code = 1;
}
finally
{
    await browser.close();
    await server?.close?.();
}
process.exit(code);
