// Takes the check's screenshot of the workspace page after it is ready and its faces settle.
// Usage: node tools/workspace-dev/ws-screenshot.mjs <origin> <chrome path> <out dir>
import { createRequire } from 'node:module';
import path from 'node:path';
import { Settings } from './shared.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(Settings.browser.playwrightPackage);
const [origin, chrome, outDir] = process.argv.slice(2);
const { width, height, settleMs, fileName } = Settings.screenshot;
const { studio, readySelector } = Settings.pages;

const browser = await chromium.launch({ executablePath: chrome });
try
{
    const page = await browser.newPage({
        viewport: {
            width,
            height,
        },
        deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(`${origin}${studio}`);
    await page.waitForSelector(readySelector);
    await page.waitForTimeout(settleMs);
    const file = path.join(outDir, fileName);
    await page.screenshot({ path: file });
    console.log(file);
    errors.forEach((error) => console.log(`page error: ${error}`));
    process.exitCode = errors.length;
}
finally
{
    await browser.close();
}
