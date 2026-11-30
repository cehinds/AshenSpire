// PLAYWRIGHT_MODULE=/path/to/playwright CHROME=/path/to/chrome \
//   node tests/score-studio-desktop-panel.browser.mjs [--shots build/qa]
// Run by hand, like the other tests/*.browser.mjs files. Real Chromium on the real Score Studio
// page: without window.scoreStudioDesktop there is no Desktop entry; with a fake bridge injected
// before load the entry opens the panel, its rows render and each action calls the bridge.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '../tools/serve.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const STUDIO_PATH = 'tools/score-studio/';
const BOOT_TIMEOUT_MS = 120000;
const SHOTS_FLAG = '--shots';
const Selector = Object.freeze(
    {
        menuEntry: '#menu-desktop',
        toolsHeading: '#menu-tools',
        panel: '#desktop-modal',
        rows: '#desktop-modal .desktop-row',
        updateButton: '#desktop-update-button',
        copyButton: '#desktop-copy-button',
        modeSelect: '#desktop-mode',
        confirmYes: '#desktop-confirm-yes',
        toolsMenu: '#studio-tools-menu',
    },
);
const Viewport = Object.freeze(
    {
        desktop: { name: 'desktop-panel-1280.png', width: 1280, height: 800 },
        phone: { name: 'desktop-panel-390.png', width: 390, height: 844 },
    },
);
const FAKE_BRIDGE_SOURCE = `
    window.__bridgeCalls = [];
    const record = (name, result) => (...args) =>
    {
        window.__bridgeCalls.push([name, ...args]);
        return Promise.resolve(result);
    };
    window.scoreStudioDesktop = {
        getInfo: record('getInfo', {
            version: '0.7.5.315',
            commit: 'abc1234def',
            channel: 'dev',
            channels: [{ id: 'dev', label: 'Dev' }, { id: 'test', label: 'Test' }],
            mode: 'workspace',
            repoFolder: 'C:\\\\Users\\\\player\\\\source\\\\repos\\\\AshenSpire-checkout',
            workspaceFolder: 'C:\\\\Users\\\\player\\\\AppData\\\\Roaming\\\\ScoreStudio',
            shellVersion: 1,
        }),
        checkForUpdate: record('checkForUpdate', {
            status: 'available',
            current: { version: '0.7.5.315' },
            latest: { version: '0.7.5.320' },
            message: '',
        }),
        applyUpdate: (...args) =>
        {
            window.__bridgeCalls.push(['applyUpdate', ...args]);
            return window.__rejectApply
                ? Promise.reject(new Error('bridge went away'))
                : Promise.resolve({ ok: true, kept: ['a.json', 'b.json'], message: '' });
        },
        setChannel: record('setChannel', { ok: true, channel: 'test' }),
        chooseRepoFolder: record('chooseRepoFolder', { ok: false, message: '' }),
        setMode: record('setMode', { ok: true, mode: 'repo', message: '' }),
        copyEditsToRepo: record('copyEditsToRepo', {
            ok: true,
            copied: ['x.json', 'y.json', 'z.json'],
            conflicts: ['c.json'],
            message: '',
        }),
        openFolder: record('openFolder', { ok: true }),
    };
`;

function shotsDirectory()
{
    const flagIndex = process.argv.indexOf(SHOTS_FLAG);
    return flagIndex < 0
        ? null
        : process.argv[flagIndex + 1];
}

async function bootPage(browser, url, viewport, withBridge)
{
    const page = await browser.newPage({ viewport });
    if (withBridge)
    {
        await page.addInitScript(FAKE_BRIDGE_SOURCE);
    }
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`${url}${STUDIO_PATH}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(Selector.toolsHeading, { timeout: BOOT_TIMEOUT_MS });
    await page.waitForFunction(
        (selector) => document.querySelectorAll(`${selector} > *`).length > 0,
        Selector.toolsMenu,
        { timeout: BOOT_TIMEOUT_MS },
    );
    return { page, pageErrors };
}

async function openPanel(page)
{
    await page.locator(Selector.toolsHeading).click();
    await page.locator(Selector.menuEntry).click();
    await page.locator(Selector.panel).waitFor({ state: 'visible' });
}

async function bridgeCalls(page)
{
    return page.evaluate(() => window.__bridgeCalls.map((call) => call[0]));
}

async function checkWithoutBridge(browser, url)
{
    const { page, pageErrors } = await bootPage(browser, url, Viewport.desktop, false);
    assert.equal(await page.locator(Selector.menuEntry).count(), 0, 'no Desktop entry in browser');
    assert.equal(await page.locator(Selector.panel).count(), 0, 'no Desktop panel in browser');
    assert.deepEqual(pageErrors, [], 'the browser version boots without errors');
    await page.close();
}

async function checkRows(page)
{
    await openPanel(page);
    const rowText = await page.locator(Selector.rows).allInnerTexts();
    assert.equal(rowText.length, 6, 'version, channel, update, mode, repo and edits rows');
    assert.match(rowText[0], /0\.7\.5\.315 · dev/);
    assert.match(
        await page.locator(`${Selector.rows} >> nth=0`).getAttribute('title'),
        /abc1234def/,
    );
    assert.match(rowText[2], /Not checked/);
    assert.equal(await page.locator(Selector.copyButton).isDisabled(), false);
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
    );
    assert.equal(overflow, false, 'no horizontal page scroll');
}

async function checkUpdateAndCopy(page)
{
    await page.locator(Selector.updateButton).click();
    await page.locator(Selector.confirmYes).waitFor({ state: 'visible' });
    assert.match(
        await page.locator('.desktop-question').innerText(),
        /Update to dev 0\.7\.5\.320\?/,
    );
    await page.locator(Selector.confirmYes).click();
    await page.locator('.desktop-note').waitFor();
    assert.match(await page.locator('.desktop-note').innerText(), /Kept your 2 edited files/);
    assert.equal(await page.locator('.desktop-note').getAttribute('title'), 'a.json\nb.json');
    await page.locator(Selector.copyButton).click();
    await page.locator(Selector.confirmYes).click();
    await page.locator('.desktop-tone-warn', { hasText: 'Copied 3, conflicts 1' }).waitFor();
    const calls = await bridgeCalls(page);
    for (const name of ['getInfo', 'checkForUpdate', 'applyUpdate', 'copyEditsToRepo'])
    {
        assert.ok(calls.includes(name), `${name} was called`);
    }
}

async function checkModeConfirm(page)
{
    await page.locator(Selector.modeSelect).selectOption('repo');
    await page.locator(Selector.confirmYes).click();
    await page.waitForFunction(() => window.__bridgeCalls.some((call) => call[0] === 'setMode'));
}

async function checkRejectedApply(browser, url)
{
    const { page } = await bootPage(browser, url, Viewport.desktop, true);
    await page.evaluate(() =>
    {
        window.__rejectApply = true;
    });
    await openPanel(page);
    await page.locator(Selector.updateButton).click();
    await page.locator(Selector.confirmYes).click();
    await page.locator('.desktop-tone-warn', { hasText: 'bridge went away' }).waitFor();
    assert.equal(await page.locator(Selector.updateButton).isDisabled(), false, 'panel re-enabled');
    await page.close();
}

async function takeShots(browser, url, directory)
{
    await mkdir(directory, { recursive: true });
    for (const viewport of [Viewport.desktop, Viewport.phone])
    {
        const { page } = await bootPage(browser, url, viewport, true);
        await openPanel(page);
        await page.locator(Selector.updateButton).click();
        await page.locator(Selector.confirmYes).click();
        await page.locator('.desktop-note').waitFor();
        await page.locator(Selector.copyButton).click();
        await page.locator(Selector.confirmYes).click();
        await page.locator('.desktop-tone-warn', { hasText: 'Copied' }).waitFor();
        await page.screenshot({ path: join(directory, viewport.name) });
        await page.close();
    }
}

const server = await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const browser = await chromium.launch(
    {
        executablePath: process.env.CHROME || undefined,
        args: ['--no-sandbox'],
    },
);
try
{
    await checkWithoutBridge(browser, server.url);
    const { page, pageErrors } = await bootPage(browser, server.url, Viewport.desktop, true);
    await checkRows(page);
    await checkUpdateAndCopy(page);
    await checkModeConfirm(page);
    await checkRejectedApply(browser, server.url);
    assert.deepEqual(pageErrors, [], 'the desktop version boots without errors');
    await page.close();
    const directory = shotsDirectory();
    if (directory)
    {
        await takeShots(browser, server.url, directory);
    }
    console.log('score-studio desktop panel browser test: PASS');
}
finally
{
    await browser.close();
    await server.close?.();
}
