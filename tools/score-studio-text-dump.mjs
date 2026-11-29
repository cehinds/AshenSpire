// Writes every word Score Studio shows (each element's own text and its labelling attributes,
// hidden ones too) to a file, so a text move can be proved unchanged with a plain diff.
// Usage: node tools/score-studio-text-dump.mjs --out <file> [--root <tree>] [--click <selector>]...
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_PATH = '/tools/score-studio/index.html';
const READY_SELECTOR = '#menu-file';
const SETTLE_MS = 2500;
const CLICK_SETTLE_MS = 500;
const LOAD_TIMEOUT_MS = 60000;
const VIEWPORT = Object.freeze(
    {
        width: 1280,
        height: 800,
    },
);
const FLAGS = Object.freeze(
    {
        out: '--out',
        root: '--root',
        click: '--click',
    },
);
const FALLBACK_PLAYWRIGHT = '/opt/node-tools/node_modules/playwright/index.js';

function parseArgs(argv)
{
    const options = {
        out: null,
        root: ROOT,
        clicks: [],
    };
    for (let index = 0; index < argv.length; index += 1)
    {
        const flag = argv[index];
        const value = argv[index + 1];
        if (flag === FLAGS.out)
        {
            options.out = resolve(value);
        }
        if (flag === FLAGS.root)
        {
            options.root = resolve(value);
        }
        if (flag === FLAGS.click)
        {
            options.clicks.push(value);
        }
    }
    return options;
}

function loadChromium()
{
    const require = createRequire(import.meta.url);
    try
    {
        return require('playwright').chromium;
    }
    catch
    {
        return require(FALLBACK_PLAYWRIGHT).chromium;
    }
}

// Runs in the page: one line per element that has its own text or a labelling attribute.
function collectPageText()
{
    const labelAttributes = [
        'title',
        'aria-label',
        'placeholder',
        'value',
        'alt',
    ];
    const lines = [];
    for (const element of document.body.querySelectorAll('*'))
    {
        const ownText = [...element.childNodes]
            .filter((node) => node.nodeType === Node.TEXT_NODE)
            .map((node) => node.textContent.replace(/\s+/g, ' '))
            .join('|')
            .trim();
        const attributes = labelAttributes
            .filter((name) => element.hasAttribute(name))
            .map((name) => `${name}=${element.getAttribute(name)}`);
        if (!ownText && !attributes.length)
        {
            continue;
        }
        const where = element.id
            ? `${element.tagName.toLowerCase()}#${element.id}`
            : element.tagName.toLowerCase();
        lines.push([where, ownText, ...attributes].join('\t'));
    }
    return lines;
}

async function dumpStudio(baseUrl, clicks)
{
    // CHROME or CHROME_PATH picks a local browser, as qa-sandbox does.
    const executablePath = process.env.CHROME || process.env.CHROME_PATH || undefined;
    const browser = await loadChromium().launch({ executablePath });
    try
    {
        const page = await browser.newPage({ viewport: VIEWPORT });
        await page.goto(`${baseUrl}${STUDIO_PATH}`, {
            waitUntil: 'networkidle',
            timeout: LOAD_TIMEOUT_MS,
        });
        await page.waitForSelector(READY_SELECTOR, { state: 'attached' });
        await page.waitForTimeout(SETTLE_MS);
        for (const selector of clicks)
        {
            await page.click(selector);
            await page.waitForTimeout(CLICK_SETTLE_MS);
        }
        return await page.evaluate(collectPageText);
    }
    finally
    {
        await browser.close();
    }
}

async function main(argv)
{
    const options = parseArgs(argv);
    if (!options.out)
    {
        console.error(`score-studio-text-dump: ${FLAGS.out} <file> is required`);
        return 2;
    }
    const { serve } = await import('./serve.mjs');
    const served = await serve({
        root: options.root,
        port: 0,
        open: false,
        quiet: true,
        host: '127.0.0.1',
    });
    try
    {
        const lines = await dumpStudio(served.url.replace(/\/$/, ''), options.clicks);
        writeFileSync(options.out, `${lines.join('\n')}\n`);
        console.log(`score-studio-text-dump: ${lines.length} lines to ${options.out}`);
        return 0;
    }
    finally
    {
        served.server.close();
    }
}

process.exitCode = await main(process.argv.slice(2));
