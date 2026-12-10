// Drives Score Studio in a real browser at 1280x800: a Class card is made, a deck is made and
// given to the class in the Inspector, the deck is marked active from its right-click, then Save
// and a reload (with the local draft cleared) bring the same records back.
// Needs a running Studio: node tools/score-studio/launch.mjs --no-open --port 4261
// STUDIO_URL=http://localhost:4261/tools/score-studio/ PLAYWRIGHT_MODULE=/path/to/playwright \
//   CHROME=/path/to/chrome SHOTS=/path/to/folder node tests/score-studio-class-kind.browser.mjs
// A Save writes games/ashenspire/content/studio/*.json in the served checkout; delete them afterwards.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const STUDIO_URL = process.env.STUDIO_URL ?? 'http://localhost:4261/tools/score-studio/';
const SHOTS = process.env.SHOTS ?? join(process.env.TEMP ?? '.', 'studio-class-kind');
const CLASS_NAME = 'Ashblade';
const DECK_NAME = 'Ember Deck';
const TEMP_CLASS = 'Temp Class';
const FRAME = '#frame';
const DECK_TILES = `${FRAME} .tile[data-tile-kind="deck"]`;
const CLASS_TILES = `${FRAME} .tile[data-tile-kind="class"]`;
const READY = '[data-workspace-ready]';
const TILE_CLICK = { position: { x: 40, y: 60 } };

mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const shot = name => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const tileNamed = (selector, name) => page.locator(selector).filter({ hasText: name }).first();
const visibleText = text => page.locator(`text="${text}" >> visible=true`).last();

async function openStudio()
{
  await page.goto(STUDIO_URL);
  await page.waitForSelector(READY, { timeout: 60000 });
  await page.waitForTimeout(2500);
}

async function typeIntoModal(value)
{
  const input = page.locator('.modal input').first();
  await input.fill(value);
  await page.locator('.modal button.primary, .modal .primary').first().click();
  await page.waitForTimeout(400);
}

async function setField(label, value)
{
  const row = page.locator(`${FRAME} .row`, { hasText: label }).first();
  await row.locator('button').first().click();
  await typeIntoModal(value);
}

async function pickClassOf(deckName, className)
{
  await tileNamed(DECK_TILES, deckName).click(TILE_CLICK);
  await page.waitForTimeout(500);
  await page.locator(`${FRAME} .row`, { hasText: 'Class' }).locator('button').first().click();
  await visibleText(className).click();
  await page.waitForTimeout(500);
}

await openStudio();
assert.equal(await page.locator('#decks-modal').count(), 0, 'the old dialog is gone');
await shot('01-gallery-classes');

await page.getByRole('button', { name: '+ New class' }).click();
await page.waitForTimeout(600);
await setField('Name', CLASS_NAME);
await setField('Max HP', '90');
await shot('02-class-inspector');
assert.ok(await tileNamed(CLASS_TILES, CLASS_NAME).count(), 'the class card is in the gallery');

await page.getByText('File', { exact: true }).first().click();
await page.getByText('New deck…', { exact: true }).first().click();
await page.getByPlaceholder('My deck').fill(DECK_NAME);
await page.getByRole('button', { name: 'Create' }).click();
await page.waitForTimeout(1200);
await pickClassOf(DECK_NAME, CLASS_NAME);
await shot('03-deck-inspector');

await tileNamed(DECK_TILES, DECK_NAME).click({ button: 'right', ...TILE_CLICK });
await page.locator(FRAME).getByText('Set as active deck list').click();
await page.waitForTimeout(800);
await shot('04-active-badge');
assert.ok(await tileNamed(DECK_TILES, DECK_NAME).locator('.badge.active').count(), 'the badge');
assert.match(await tileNamed(CLASS_TILES, CLASS_NAME).textContent(), /1 deck/);

await page.getByRole('button', { name: '+ New class' }).click();
await page.waitForTimeout(600);
await setField('Name', TEMP_CLASS);
await tileNamed(CLASS_TILES, TEMP_CLASS).click({ button: 'right', ...TILE_CLICK });
await page.locator(FRAME).getByText('Delete', { exact: true }).click();
await page.waitForTimeout(500);
await shot('05-delete-confirm');
assert.ok(await page.locator('dialog[open], .modal').count(), 'delete asks in a modal');
await page.getByRole('button', { name: 'Delete' }).last().click();
await page.waitForTimeout(600);
assert.equal(await page.locator(CLASS_TILES).filter({ hasText: TEMP_CLASS }).count(), 0);

await page.getByText('File', { exact: true }).first().click();
await page.locator(FRAME).getByText('Save project (Ctrl+S)').click();
await page.waitForFunction(
  () => document.getElementById('draft-status')?.textContent.includes('Saved'),
  null,
  { timeout: 30000 },
);
await shot('06-saved');
const saved = await page.evaluate(
  () => fetch('/games/ashenspire/content/studio/decks.json').then(response => response.json()),
);
assert.ok(saved.classes.some(row => row.name === CLASS_NAME), 'the class is in the saved file');
assert.ok(saved.decks.some(row => row.name === DECK_NAME && row.isActiveDeckList));

await page.evaluate(() => localStorage.clear());
await openStudio();
await shot('07-after-reload');
const classTile = tileNamed(CLASS_TILES, CLASS_NAME);
assert.ok(await classTile.count(), 'the class card came back');
assert.match(await classTile.textContent(), /1 deck/);
assert.ok(await tileNamed(DECK_TILES, DECK_NAME).locator('.badge.active').count(), 'badge back');
await tileNamed(DECK_TILES, DECK_NAME).click(TILE_CLICK);
await page.waitForTimeout(600);
assert.match(await page.locator(`${FRAME} .row`, { hasText: 'Class' }).first().textContent(), /Ashblade/);
await shot('08-deck-class-after-reload');

await page.getByText('Tools', { exact: true }).first().click();
await page.waitForTimeout(400);
await shot('09-tools-menu');
assert.equal(await page.getByText('Manage decks and classes').count(), 0);
assert.deepEqual(errors, []);
await browser.close();
console.log('class kind: ok');
