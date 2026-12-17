// Drives Score Studio in a real browser at 1280x800: with Code beside the gallery, selecting a
// card, a loadout, a deck and a class opens each one's JSON as the italic preview tab with the
// record's range marked; editing the preview pins it; Follow selection Off stops the follow;
// the breadcrumbs show the JSON path under the caret and jump.
// Needs a running Studio: node tools/score-studio/launch.mjs --no-open --port 4331
// STUDIO_URL=http://localhost:4331/tools/score-studio/ PLAYWRIGHT_MODULE=/path/to/playwright \
//   CHROME=/path/to/chrome SHOTS=/path/to/folder node tests/score-studio-code-follow.browser.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const STUDIO_URL = process.env.STUDIO_URL ?? 'http://localhost:4331/tools/score-studio/';
const SHOTS = process.env.SHOTS ?? join(process.env.TEMP ?? '.', 'studio-code-follow');
const READY = '[data-workspace-ready]';
const CODE_TAB = '.well-tab[data-tab="K"]';
const CODE = '#code-view';
const TILE_CLICK = { position: { x: 40, y: 60 } };
const SETTLE_MS = 500;
const KINDS = ['card', 'loadout', 'deck', 'class'];

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const shot = name => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const tile = (kind, nth = 0) => page.locator(`#frame .tile[data-tile-kind="${kind}"]`).nth(nth);

const codeState = () => page.evaluate(() =>
{
    const tabs = [...document.querySelectorAll('#code-view .code-tab')].map(tab => ({
        active: tab.classList.contains('active'),
        preview: tab.classList.contains('preview'),
        label: tab.textContent,
    }));
    const band = document.querySelector('#code-view .code-range');
    const area = document.querySelector('#code-view .code-area');
    return {
        tabs,
        bandShown: Boolean(band) && !band.hidden && band.style.height !== '',
        crumbs: document.querySelector('#code-view .code-crumbs')?.innerText ?? '',
        text: area?.value ?? '',
    };
});

async function choose(kind, nth = 0)
{
    await tile(kind, nth).scrollIntoViewIfNeeded();
    await tile(kind, nth).click(TILE_CLICK);
    await page.waitForTimeout(SETTLE_MS);
    return codeState();
}

async function chooseMenuRow(menuName, rowText)
{
    await page.locator('#frame [data-menu]', { hasText: new RegExp(`^${menuName}$`) }).first()
        .click();
    await page.locator('.menu .mi', { hasText: rowText }).click();
    await page.waitForTimeout(SETTLE_MS);
}

await page.goto(STUDIO_URL);
await page.waitForSelector(READY, { timeout: 60000 });
await page.locator(CODE_TAB).click({ button: 'right' });
await page.locator('.menu .mi', { hasText: 'New Vertical Document Group' }).click();
await page.waitForSelector(CODE, { timeout: 10000 });

for (const kind of KINDS)
{
    const state = await choose(kind);
    const active = state.tabs.filter(found => found.active);
    assert.equal(active.length, 1, `${kind}: one tab shows`);
    assert.ok(active[0].preview, `${kind}: it is the preview tab`);
    assert.ok(state.bandShown, `${kind}: the record's range is marked`);
    assert.ok(state.crumbs.includes('›'), `${kind}: the breadcrumbs show`);
    const record = JSON.parse(state.text);
    assert.ok(record.id, `${kind}: the text is that record's JSON`);
    assert.ok(
        state.crumbs.includes(`${record.id.replaceAll('/', '_')}.json`),
        `${kind}: crumbs name it`,
    );
    assert.equal(state.tabs.length, 1, `${kind}: the preview replaced the last one`);
    await shot(`follow-${kind}`);
}

// Editing the preview pins it; the next selection opens a second tab.
await choose('card', 1);
await page.locator(`${CODE} .code-area`).click();
await page.keyboard.press('Control+End');
await page.keyboard.type(' ');
await page.waitForTimeout(SETTLE_MS);
const edited = await codeState();
assert.equal(edited.tabs[0].preview, false, 'the edited tab is pinned');
await shot('pinned-by-edit');
await page.locator(`${CODE} .live-banner button`, { hasText: 'Revert' }).click();
const second = await choose('loadout');
assert.equal(second.tabs.length, 2, 'a pinned tab stays and the preview opens beside it');
assert.equal(second.tabs.filter(found => found.preview).length, 1);

// Breadcrumbs follow the caret, and a crumb's menu jumps to a value beside it.
await choose('card', 2);
const area = page.locator(`${CODE} .code-area`);
await area.evaluate(element =>
{
    const effects = element.value.indexOf('"effects"');
    const caret = element.value.indexOf('"', element.value.indexOf('{', effects));
    element.focus();
    element.setSelectionRange(caret, caret);
    element.dispatchEvent(new Event('keyup', { bubbles: true }));
});
await page.waitForTimeout(SETTLE_MS);
assert.match((await codeState()).crumbs, /effects\[0\]/);
await shot('breadcrumbs');
await page.locator(`${CODE} .crumb-drop`).last().click();
const siblings = await page.locator('.menu .mi').allTextContents();
assert.ok(siblings.length >= 2, 'the crumb menu lists the values beside it');
await shot('breadcrumb-menu');
await page.locator('.menu .mi').nth(1).click();
const jumped = await area.evaluate(element =>
    element.value.slice(element.selectionStart, element.selectionEnd)
);
assert.ok(jumped.length > 0, 'the jump selects the value');

// Follow selection Off stops the follow; On follows the selection again.
await chooseMenuRow('View', 'Follow selection: Off');
const before = (await codeState()).tabs;
await choose('deck');
assert.deepEqual((await codeState()).tabs, before, 'Off: nothing opens');
await chooseMenuRow('View', 'Follow selection: JSON only');
const after = await codeState();
assert.ok(
    after.tabs.some(found => found.active && found.label.startsWith('deck')),
    'On: follows again',
);

assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log(`code follow OK, screenshots in ${SHOTS}`);
