// PLAYWRIGHT_MODULE=/path/to/playwright-core node tests/layers-heuristic.browser.mjs
// Real mouse input on the Rules text box: a resize writes offsets rounded to the frame precision
// and the pin label says % of card width; clicking the box lights its Layers row; selecting and
// clearing add or remove no Layers row node.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import cases from './fixtures/layers-heuristic-browser.json' with { type: 'json' };
import frameConfig from '../tools/score-studio/studio/partFrameApi.json' with { type: 'json' };
import { serve } from '../tools/serve.mjs';

const { env, selectors, titles, modules } = cases;
const { chromium } = createRequire(import.meta.url)(
    process.env[env.playwright] || cases.defaultPlaywright,
);
const external = process.env[env.baseUrl];
const server = external
    ? null
    : await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const base = external || server.url;
const browser = await chromium.launch({ executablePath: process.env[env.chrome] || undefined });

function Fill(template, values)
{
    return template.replace(new RegExp(cases.tokenPattern, cases.tokenFlags), (whole, key) => values[key]);
}

const centreOf = (rect) => ({ x: rect.left + rect.width / cases.halfDivisor, y: rect.top + rect.height / cases.halfDivisor });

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
    const point = centreOf(await rectOf(page, selectors.layer));
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(cases.settleMs);
    assert.ok(await page.locator(selectors.controlBox).count() > 0, titles.noHandles);
}

async function dragFrom(page, from, delta)
{
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + delta.x, from.y + delta.y, { steps: cases.moveSteps });
    await page.mouse.up();
    await page.waitForTimeout(cases.settleMs);
}

const pinBar = (page) => page.locator(Fill(selectors.pinBar, { edge: cases.pinEdge }));

async function pinBottomEdge(page)
{
    await page.evaluate(async (names) =>
    {
        const api = await import(names.modules.frame);
        await api.WritePartFrame(names.boxPart, { pin: { to: names.pinTarget, edges: {} } });
    }, cases);
    await page.waitForTimeout(cases.settleMs);
    await clickBox(page);
    await pinBar(page).click();
    await page.waitForTimeout(cases.settleMs);
    assert.ok(await pinBar(page).evaluate(
        (bar, pinnedClass) => bar.classList.contains(pinnedClass),
        cases.pinnedClass,
    ), titles.noPin);
}

const storedNumbers = (page) => page.evaluate(async (names) =>
{
    const api = await import(names.modules.frame);
    const { frame, pin } = api.ResolvePartFrame(null, names.boxPart);
    return [...Object.values(frame), ...Object.values(pin.edges ?? {})]
        .filter((value) => typeof value === names.numberType);
}, cases);

const decimalsOf = (value) => String(value).split(cases.decimalSeparator)[1]?.length ?? 0;

async function checkRounding(page)
{
    await pinBottomEdge(page);
    const handle = centreOf(await rectOf(page, selectors.handle));
    await dragFrom(page, handle, cases.resizeDelta);
    const numbers = await storedNumbers(page);
    const tooLong = numbers.filter((value) => decimalsOf(value) > frameConfig.decimals);
    assert.deepEqual(tooLong, [], Fill(titles.round, {
        digits: frameConfig.decimals,
        values: tooLong.join(cases.listSeparator),
    }));
    await clickBox(page);
    const label = await pinBar(page).getAttribute(cases.labelAttribute);
    assert.ok(label.includes(cases.percentWords) && !new RegExp(cases.longFloat).test(label), Fill(titles.label, { label }));
}

async function checkActiveRow(page)
{
    await page.keyboard.press(cases.escapeKey);
    await page.waitForTimeout(cases.settleMs);
    await clickBox(page);
    const rows = await page.locator(selectors.activeRow).allInnerTexts();
    assert.ok(rows.length === 1 && rows[0].includes(cases.boxRowLabel), Fill(titles.active, { rows: rows.join(cases.rowJoiner) }));
}

async function checkNoChurn(page)
{
    await page.evaluate(([panelSelector, rowSelector]) =>
    {
        const touched = [];
        const counts = (nodes) => [...nodes]
            .filter((node) => node.nodeType === Node.ELEMENT_NODE)
            .filter((node) => node.matches(rowSelector) || node.querySelector(rowSelector));
        new MutationObserver((records) => records.forEach((record) =>
        {
            touched.push(...counts(record.addedNodes), ...counts(record.removedNodes));
        })).observe(document.querySelector(panelSelector), { childList: true, subtree: true });
        window.rowChurn = touched;
    }, [selectors.layersPanel, selectors.row]);
    await page.keyboard.press(cases.escapeKey);
    await page.waitForTimeout(cases.settleMs);
    await clickBox(page);
    await page.keyboard.press(cases.escapeKey);
    await page.waitForTimeout(cases.settleMs);
    const count = await page.evaluate(() => window.rowChurn.length);
    assert.equal(count, 0, Fill(titles.churn, { count }));
}

let code = 0;
try
{
    const page = await browser.newPage({ viewport: cases.viewport });
    const errors = [];
    page.on(cases.errorEvent, (error) => errors.push(error.message));
    await openRules(page);
    await clickBox(page);
    await checkActiveRow(page);
    await checkNoChurn(page);
    await checkRounding(page);
    assert.deepEqual(errors, [], errors.join(cases.rowJoiner));
    console.log(cases.passed);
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
