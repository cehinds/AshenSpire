// PLAYWRIGHT_MODULE=/path/to/playwright CHROME=/path/to/chrome \
//   node tests/content-editor-sections.browser.mjs
// Run by hand like the other tests/*.browser.mjs files. Each Game content section in the fixture
// opens, takes one edit and saves it; the save lands in a temp copy, never in the repo.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { StartTempContentServer } from './helpers/content-editor-browser.mjs';
import { UI_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-sections.json', import.meta.url),
    'utf8',
));
const SELECTORS = FIXTURE.selectors;
const SAVE_ACTION = 'Save';
const SAVE_TEXT = UI_CONFIG.buttons.find((button) => button.action === SAVE_ACTION).text;
const POLL_MS = 100;
const NO_SANDBOX = '--no-sandbox';
const TEXT_ENCODING = 'utf8';
const TITLE_ATTRIBUTE = 'title';
const requireModule = createRequire(import.meta.url);
const { chromium } = requireModule(process.env.PLAYWRIGHT_MODULE || 'playwright');

function exactText(selector, text)
{
    return `${selector}:text-is(${JSON.stringify(text)})`;
}

async function openSection(page, baseUrl, section)
{
    const query = new URLSearchParams({ [UI_CONFIG.sectionParam]: section });
    const address = `${baseUrl}${FIXTURE.studioPath}?${query}`;
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    // The tab bar is hidden behind the content-type picker, so the tab is clicked in the page.
    await page.waitForFunction(
        ([tabSelector, editorSelector]) =>
        {
            document.querySelector(tabSelector)?.click();
            return Boolean(document.querySelector(editorSelector));
        },
        [
            SELECTORS.contentTab,
            SELECTORS.editor,
        ],
        {
            timeout: FIXTURE.timeoutMs,
            polling: POLL_MS,
        },
    );
    await page.locator(SELECTORS.entry).first().waitFor({ timeout: FIXTURE.timeoutMs });
}

async function pickEntry(page, testCase)
{
    await page.locator(SELECTORS.search).fill(testCase.search);
    const name = exactText(SELECTORS.entryName, testCase.entry);
    await page.locator(`${SELECTORS.entry}:has(${name})`).first().click();
}

function fieldLabel(label)
{
    return exactText(SELECTORS.label, label);
}

function fieldControl(page, label)
{
    const labelled = `${SELECTORS.field}:has(> ${fieldLabel(label)})`;
    return page.locator(`${SELECTORS.form} ${labelled} ${SELECTORS.control}`).first();
}

// A case with a `hint` checks the words the field's label shows on hover.
async function checkHint(page, testCase)
{
    if (!testCase.hint)
    {
        return;
    }
    const label = page.locator(`${SELECTORS.form} ${fieldLabel(testCase.field)}`).first();
    assert.equal(await label.getAttribute(TITLE_ATTRIBUTE), testCase.hint, testCase.field);
}

async function waitForText(path, written)
{
    const deadline = Date.now() + FIXTURE.timeoutMs;
    while (Date.now() < deadline)
    {
        if (readFileSync(path, TEXT_ENCODING).includes(written))
        {
            return true;
        }
        await new Promise((done) => setTimeout(done, POLL_MS));
    }
    return false;
}

async function runEditCase(page, server, testCase)
{
    await openSection(page, server.url, testCase.section);
    await pickEntry(page, testCase);
    await checkHint(page, testCase);
    await fieldControl(page, testCase.field).fill(String(testCase.value));
    await page.locator(exactText(SELECTORS.save, SAVE_TEXT)).click();
    const savedPath = join(server.contentRoot, testCase.file);
    const saved = await waitForText(savedPath, testCase.written);
    assert.ok(saved, `${testCase.section}: ${testCase.file} holds ${testCase.written}`);
}

async function runSelectCase(page, server, testCase)
{
    await openSection(page, server.url, testCase.section);
    await pickEntry(page, testCase);
    const control = fieldControl(page, testCase.field);
    assert.equal(await control.inputValue(), testCase.shown, `${testCase.section}: select value`);
    const flagged = await page.locator(`${SELECTORS.form} ${SELECTORS.hasProblem}`).count();
    assert.equal(flagged, 0, `${testCase.section}: ${testCase.shown} is a listed option`);
}

const server = await StartTempContentServer({
    repoRoot: process.cwd(),
    copyPaths: FIXTURE.copyPaths,
    tempPrefix: FIXTURE.tempPrefix,
});
const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: [NO_SANDBOX],
});
try
{
    const page = await browser.newPage({ viewport: FIXTURE.viewport });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    for (const testCase of FIXTURE.cases)
    {
        await runEditCase(page, server, testCase);
        console.log(`ok ${testCase.section}: saved ${testCase.written}`);
    }
    for (const testCase of FIXTURE.selects)
    {
        await runSelectCase(page, server, testCase);
        console.log(`ok ${testCase.section}: ${testCase.field} shows ${testCase.shown}`);
    }
    assert.deepEqual(pageErrors, [], 'no uncaught page errors');
    console.log(`content editor sections browser: ok; temp tree ${server.contentRoot}`);
}
finally
{
    await browser.close();
    server.Close();
}
process.exit(0);
