// PLAYWRIGHT_MODULE=/path/to/playwright CHROME=/path/to/chrome node tests/score-studio.browser.mjs
// Like the other tests/*.browser.mjs files it is run by hand: no workflow or run-node.mjs list picks these up.
// Real Chromium on the real Score Studio page (the workspace, tools/score-studio/). Guards the audit's broken
// basics: card faces render at card size (the game's card stylesheets are linked), an edit reaches the local
// draft (auto-save runs after the edit, not before), and the gallery face shows what the Inspector edits.
// STUDIO_PAGE=tools/score-studio/workspace.html points it at another page of the same markup.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scoring } from '../src/content/generated/scoring.js';
import { configuredCustomCardIds, registries } from '../tools/lib/cardBudgetMeasure.mjs';
import { serve } from '../tools/serve.mjs';
import {
  CARD_TILE,
  CURRENT_TILE,
  DRAFT_KEY,
  EFFECT_ROW,
  FieldText,
  GapTracker,
  HEADER_CP,
  MENU_ROW,
  NAME_INPUT,
  OpenStudio,
  Pause,
  PickField,
  PickFromButton,
  ReloadClean,
  RenameCard,
  RunMenu,
  SelectCard,
  ShowTab,
  TileSelector,
} from './helpers/score-studio-workspace-driver.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

// Browser plugin not available; use the repository's private Playwright browser.
const CORE_POOL_IDS = registries.cards.all().filter(card => card && card.id && card.name && !card.ruleTemplate
  && (card.id.startsWith('core.') || card.id.startsWith('subclass.') || configuredCustomCardIds.has(card.id))).map(card => card.id).sort();
const CORE_POOL_SIZE = CORE_POOL_IDS.length;
const NATIVE_CARDS = [
  { id: 'custom.card_mwx2mb6p', name: 'Ward', sp: '0', mp: '1' },
  { id: 'custom.copy_mwx6hh79', name: 'Arcane Bolt', sp: '0', mp: '1' },
  { id: 'custom.copy_mwx6xoww', name: 'Arcane Smash', sp: '0', mp: '1' },
];
const evidence = await mkdtemp(join(tmpdir(), 'score-studio-native-'));
const DRAFT_SETTLE_MS = 400;
const WINDOW_MENU = 'Window';
const gaps = GapTracker();

const server = await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const tileCount = (page) => page.locator(CARD_TILE).count();
const currentName = (page) => page.locator(NAME_INPUT).inputValue();
const currentCp = async (page) => Number((await page.locator(HEADER_CP).textContent()).replace(/[^\d.-]/g, ''));

// The Window menu row that shows or hides a panel, e.g. Weights; panels listed "☐" are closed.
async function openPanel(page, label) {
  await page.locator(`.topbar [data-menu]:text-is("${WINDOW_MENU}")`).click();
  await Pause(150);
  const row = page.locator(MENU_ROW).filter({ hasText: new RegExp(`^[☐☑]\\s*${label}$`) }).first();
  if ((await row.textContent()).startsWith('☐')) await row.click();
  else await page.keyboard.press('Escape');
  await Pause(600);
}

// Clicking the card words opens the text dialog; Apply writes the typed template.
async function editCardText(page, template) {
  await page.locator('[data-node="E5"] .line-row span').first().click();
  await page.locator('.form-modal textarea').fill(template);
  await page.locator('.form-modal button').filter({ hasText: /^Apply$/ }).click();
  await Pause();
}


try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await ReloadClean(page, server.url);
  await page.waitForFunction((count) => document.querySelectorAll('.tile.card-shape[data-tile-kind="card"]').length >= count, CORE_POOL_SIZE, { timeout: 120000 });

  // 1. The gallery holds the core pool, and the page raised no errors while booting.
  const tiles = await tileCount(page);
  assert.equal(tiles, CORE_POOL_SIZE, `gallery shows the ${CORE_POOL_SIZE}-card core pool`);
  assert.deepEqual(await page.locator(CARD_TILE).evaluateAll(nodes => nodes.map(node => node.dataset.tileId).sort()), CORE_POOL_IDS, 'gallery matches configured Core membership, including native custom IDs');
  for (const card of NATIVE_CARDS) {
    const tile = page.locator(TileSelector(card.id));
    assert.equal(await tile.count(), 1, `native ${card.name} appears exactly once in a fresh session`);
    await tile.click();
    assert.equal(await currentName(page), card.name);
    assert.equal(await FieldText(page, 'spCost'), card.sp);
    assert.equal(await FieldText(page, 'mpCost'), card.mp);
  }
  await SelectCard(page, 'custom.card_mwx2mb6p');
  await page.screenshot({ path: join(evidence, 'native-ward-desktop.png') });
  // A private draft replacing a shipped native ID must replace that row, never
  // append a second Ward. This context never opens the user's browser profile.
  await page.evaluate(({ key, ward, scoring }) => localStorage.setItem(key, JSON.stringify({ scoring, customCards: [{ ...ward, name: 'Restored Ward draft', _edited: true }] })),
    { key: DRAFT_KEY, ward: registries.cards.get('custom.card_mwx2mb6p'), scoring });
  await OpenStudio(page, server.url);
  await page.locator(TileSelector('custom.card_mwx2mb6p')).waitFor({ timeout: 120000 });
  assert.equal(await tileCount(page), CORE_POOL_SIZE, 'restoring a native draft does not grow the pool');
  for (const card of NATIVE_CARDS) assert.equal(await page.locator(TileSelector(card.id)).count(), 1);
  await page.waitForFunction(() => document.querySelector('.tile[data-tile-id="custom.card_mwx2mb6p"]')?.innerText.includes('Restored Ward draft'), null, { timeout: 30000 });
  await SelectCard(page, 'custom.card_mwx2mb6p');
  assert.equal(await currentName(page), 'Restored Ward draft');
  await ReloadClean(page, server.url);
  await page.waitForFunction(count => document.querySelectorAll('.tile.card-shape[data-tile-kind="card"]').length === count, CORE_POOL_SIZE, { timeout: 120000 });
  assert.deepEqual(pageErrors, [], 'no uncaught errors while the studio boots or restores a native draft');

  // 2. A card face is card-shaped. Without illustrated-cards.css its layers stack in flow and the face runs
  //    over ten times taller than it is wide.
  const face = await page.evaluate(() => {
    const box = document.querySelector('.tile.card-shape .studio-card-stage .illustrated-card-face').getBoundingClientRect();
    return { width: box.width, height: box.height };
  });
  assert.ok(face.width > 0 && face.height < face.width * 2, `card face is card-shaped (${Math.round(face.width)}x${Math.round(face.height)})`);

  // 2b. The Score parts add up to the CP the Inspector header shows (Acid Splash is Common: no rarity discount).
  await SelectCard(page, 'core.acidSplash');
  const parts = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-node="studio"] .row')];
    const labelled = (key) => rows.filter(row => row.querySelector('.k')?.textContent.trim() === key);
    const signed = rows.filter(row => /^[+−-]\d/.test(row.querySelector('.field-cell')?.textContent.trim() || '')
      && !['CP', 'Rank'].includes(row.querySelector('.k')?.textContent.trim()));
    return {
      cp: labelled('CP')[0]?.querySelector('.field-cell').textContent.trim(),
      total: signed.reduce((sum, row) => sum + Number(row.querySelector('.field-cell').textContent.trim().replace('−', '-')), 0),
      count: signed.length,
    };
  });
  assert.ok(parts.count > 0, 'Score parts lists each effect and cost with its points');
  assert.equal(parts.total, Number(parts.cp), 'the Score parts add up to the CP');
  assert.equal(String(await currentCp(page)), parts.cp, 'the Score parts CP matches the Inspector header CP');

  // 2c. An edit that changes nothing the score reads keeps the score. The edited copy used to skip the game's
  //     card projection, so retyping Acid Splash's own name charged it an extra MP and dropped CP 13 to CP 5.
  const cpBefore = await currentCp(page);
  await RenameCard(page, await currentName(page));
  assert.equal(await currentCp(page), cpBefore, 'retyping the same name leaves the score unchanged');

  // 2c. The Inspector shows the rank as a badge on the gallery face and as a Score parts row.
  const fieldAndRank = await page.evaluate(() => ({
    badge: document.querySelector(`.tile.current .studio-rank-badge`)?.textContent.trim() || '',
    rank: [...document.querySelectorAll('[data-node="studio"] .row')].find(row => row.querySelector('.k')?.textContent.trim() === 'Rank')?.textContent.match(/Rank (\d+)|Unranked/)?.[1] ?? '0',
  }));
  const ROMAN = ['U', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  assert.equal(fieldAndRank.badge, ROMAN[Number(fieldAndRank.rank)], 'the gallery face\'s rank badge matches the Score parts rank');
  await gaps.Check('Card basics fields carry weight chips (signed numbers)', async () => {
    const chip = await page.locator('#props [data-field="rarity"] .w, #props [data-field="rarity"] .weight-chip').first().textContent({ timeout: 1000 });
    assert.match(chip, /^[−+±-]\d/, `the Rarity chip shows a signed number (${chip})`);
  });

  // 3. A weight edit is staged (owner, 2026-11-23): the draft's pending copy holds it at once, the applied
  //    config only after Apply. The draft used to be written before the edit was applied.
  await openPanel(page, 'Weights');
  const draftWeight = await page.evaluate(async ({ key, settle }) => {
    const input = document.querySelector('#weights-container input');
    const before = Number(input.value);
    const next = before + 3;
    input.value = String(next);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, settle));
    const staged = JSON.parse(localStorage.getItem(key));
    const applyLabel = document.getElementById('btn-weights-apply').textContent;
    document.getElementById('btn-weights-apply').click();
    await new Promise((resolve) => setTimeout(resolve, settle));
    const applied = JSON.parse(localStorage.getItem(key));
    return {
      before,
      next,
      applyLabel,
      stagedPending: staged?.pendingScoring?.costs?.sp?.weight,
      stagedApplied: staged?.scoring?.costs?.sp?.weight,
      saved: applied?.scoring?.costs?.sp?.weight,
      pendingAfterApply: applied?.pendingScoring ?? null,
    };
  }, { key: DRAFT_KEY, settle: DRAFT_SETTLE_MS });
  assert.equal(draftWeight.stagedPending, draftWeight.next, 'the draft pending copy holds the weight just typed');
  assert.notEqual(draftWeight.stagedApplied, draftWeight.next, 'a staged weight is not applied before Apply');
  assert.equal(draftWeight.applyLabel, 'Apply (1)', 'Apply counts the staged change');
  assert.equal(draftWeight.saved, draftWeight.next, 'after Apply the draft holds the weight just typed');
  assert.equal(draftWeight.pendingAfterApply, null, 'Apply empties the pending copy');

  // 3b. An effect's "per" edit is staged, marks its row pending, and after Apply marks it changed.
  const draftPer = await page.evaluate(async ({ key, settle }) => {
    const input = document.querySelector('#weights-container .weight-row.has-per input.weight-per');
    const effect = input.getAttribute('aria-label').replace(/ per$/, '');
    const next = Number(input.value) + 1;
    input.value = String(next);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, settle));
    const rowOf = () => document.querySelector(`#weights-container .weight-row.has-per input.weight-per[aria-label="${effect} per"]`).closest('.weight-row');
    const pending = rowOf().classList.contains('is-pending');
    document.getElementById('btn-weights-apply').click();
    await new Promise((resolve) => setTimeout(resolve, settle));
    const modified = rowOf().classList.contains('is-modified');
    return { next, pending, modified, saved: JSON.parse(localStorage.getItem(key))?.scoring?.effects?.[effect]?.per };
  }, { key: DRAFT_KEY, settle: DRAFT_SETTLE_MS });
  assert.ok(draftPer.pending, 'the staged per marks its weight row pending');
  assert.equal(draftPer.saved, draftPer.next, 'after Apply the draft holds the per just typed');
  assert.ok(draftPer.modified, 'the applied per marks its weight row changed');

  // 3c. An effect row reads as a sentence, "[1] pts per [3] damage", and its example follows the boxes as typed.
  const sentence = await page.evaluate(() => {
    const row = document.querySelector('#weights-container .weight-row input.weight-per[aria-label="damage per"]').closest('.weight-row');
    const sentenceInputs = row.querySelectorAll('.weight-sentence input:not([type="checkbox"])');
    const order = [...sentenceInputs].map((el) => el.className);
    const words = [...row.querySelectorAll('.weight-sentence > :not(.weight-reset-btn)')].map((el) => (el.matches('.weight-words') ? el.textContent : `[${el.querySelector('input')?.className || el.className}]`)).filter(Boolean).join(' ');
    const weight = row.querySelector('input.weight-input');
    const per = row.querySelector('input.weight-per');
    const weightLabel = weight.getAttribute('aria-label');
    weight.value = '3';
    weight.dispatchEvent(new Event('input', { bubbles: true }));
    per.value = '5';
    per.dispatchEvent(new Event('input', { bubbles: true }));
    const example = row.querySelector('.weight-example').textContent;
    const intro = document.getElementById('weights-intro')?.textContent ?? '';
    return { order, words, weightLabel, example, intro };
  });
  assert.deepEqual(sentence.order, ['weight-input', 'weight-per'], 'the weight box comes before the per box');
  assert.equal(
    sentence.words,
    '[weight-input] pts per [weight-per] damage [weight-mult]',
    'the effect row reads "[n] pts per [n] damage", then its multiply switch (PR 3013)',
  );
  assert.equal(sentence.weightLabel, 'damage points', 'the weight box is labelled as points');
  assert.equal(sentence.example, '10 damage = 6 pts', 'the example updates live from the typed boxes (3 pts per 5 damage)');
  await gaps.Check('The Weights pane explains how the parts add up (#weights-intro)', async () => {
    assert.match(sentence.intro, /rarity discount is its CP/, 'the Weights tab explains how the parts add up');
  });

  await ShowTab(page, 'gallery');

  // 4. Renaming the selected card changes the name on its tile.
  await SelectCard(page, 'core.acidSplash');
  const renamedTo = 'Studio Smoke Name';
  await RenameCard(page, renamedTo);
  const tileText = await page.locator(CURRENT_TILE).innerText();
  assert.ok(tileText.includes(renamedTo), 'the tile shows the edited name');

  // 5. Changing the SP cost changes the cost shown on the card's gallery face.
  const nextSp = Number(await FieldText(page, 'spCost')) + 2;
  await PickField(page, 'spCost', nextSp);
  const shownSp = await page.locator(`${CURRENT_TILE} [data-card-binding="stamina"]`).first().textContent();
  assert.equal(shownSp.trim(), String(nextSp), 'the gallery face shows the edited SP cost');

  // 5b. SP scores the cost typed, like MP. The reference fight reprices an edited card: Feint's multi-hit
  //     SP floor turned 0 SP into 3, and Brace stayed at 0 SP whatever was typed.
  const spPart = () => page.evaluate(() => {
    const row = [...document.querySelectorAll('[data-node="studio"] .row')].find(r => r.querySelector('.k')?.textContent.trim() === 'SP');
    return { total: row ? Number(row.querySelector('.field-cell').textContent.trim().replace('−', '-')) : 0, title: row?.querySelector('.k').title || '' };
  });
  await SelectCard(page, 'core.feint');
  await PickField(page, 'spCost', 0);
  const feint = await spPart();
  assert.equal(feint.total, 0, '0 SP scores 0 on a multi-hit card');
  await SelectCard(page, 'core.brace');
  await PickField(page, 'spCost', 2);
  const brace = await spPart();
  const braceWeight = Number(brace.title.match(/-?[\d.]+ per point/)?.[0].match(/-?[\d.]+/)[0]);
  assert.ok(braceWeight < 0, `the SP part names its weight (${braceWeight})`);
  assert.equal(brace.total, 2 * braceWeight, '2 SP scores 2 x the SP weight on Brace');

  // 5c. The damage box is the card's own number, before the hero's bonus, so every number down to 0 sticks.
  //     The Starseer's INT and focus made Arcane Spark print 3 at any amount up to 1, so 1 snapped back to 3.
  const kept = {};
  for (const typed of [0, 1, 2, 5]) {
    await SelectCard(page, 'core.spark');
    await PickFromButton(page, `${EFFECT_ROW}[data-effect="0"] .ctl:nth-of-type(2)`, typed);
    await SelectCard(page, 'core.strike');
    await SelectCard(page, 'core.spark');
    kept[typed] = (await page.locator(`${EFFECT_ROW}[data-effect="0"] .ctl:nth-of-type(2)`).textContent()).trim();
  }
  assert.deepEqual(kept, { 0: '0', 1: '1', 2: '2', 5: '5' }, 'Arcane Spark keeps the damage typed, 0 included');

  // 6. Removing the effects a card's text names drops those sentences from the text, so the face stops
  //    listing them. Acid Splash's text is "Apply {frail} Frail and {vulnerable} Vulnerable."
  await SelectCard(page, 'core.acidSplash');
  while (await page.locator(`${EFFECT_ROW} .x`).count()) {
    await page.locator(`${EFFECT_ROW} .x`).first().click();
    await Pause(200);
  }
  const text = await page.locator('[data-node="E5"] .line-row').first().textContent();
  assert.ok(!text.includes('{frail}') && !text.includes('{vulnerable}'), `removed statuses leave the card text (${text})`);
  assert.ok(!/Frail|\{frail\}/.test(await page.locator(CURRENT_TILE).innerText()), 'the card face no longer lists the removed Frail');
  // 6b. A {token} typed into the text with no effect behind it is still flagged, in the Inspector and on the tile.
  await editCardText(page, 'Apply {frail} Frail.');
  await gaps.Check('The Inspector warns about a {token} typed into the card text with no effect behind it', async () => {
    assert.match(await page.locator('[data-node="E5"]').innerText(), /Card text mentions \{frail\}, but the card has no Frail effect\./);
    assert.ok(await page.locator(`${TileSelector('core.acidSplash')} .text-warn-chip`).count(), 'the tile is marked');
  });

  // 7. Card text Auto writes the text from the effects and keeps it in step as features change.
  const autoMark = page.locator('[data-node="E5"] .line-row .v');
  assert.equal((await autoMark.textContent()).trim(), 'Custom', 'typed card text is Custom');
  await autoMark.click();
  await Pause();
  assert.equal((await autoMark.textContent()).trim(), 'Auto', 'the mark switches the text to Auto');
  const cardWords = () => page.locator('[data-node="E5"] .line-row span').first().textContent();
  assert.equal((await cardWords()).trim(), 'No effect.', 'Auto rewrites the text straight away');
  await PickFromButton(page, '[data-node="E3"] .add-link', 'Block');
  assert.match(await cardWords(), /Gain \d+ Block\./, 'Auto adds the new effect to the text');
  await editCardText(page, 'My own words.');
  assert.equal((await autoMark.textContent()).trim(), 'Custom', 'typing in the text turns Auto off');

  // 8. Every Studio section folds and the fold is remembered.
  const folded = await page.evaluate(async () => {
    const labels = [...document.querySelectorAll('#props .section-label, #props .sub-section-label')];
    const result = { foldable: labels.every(label => label.getAttribute('aria-expanded') !== null), count: labels.length };
    const label = labels.find(node => node.textContent.includes('Score parts')) || labels[0];
    label.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    result.collapsed = label.getAttribute('aria-expanded') === 'false';
    result.stored = Object.keys(localStorage).filter(name => /fold|section/i.test(name)).length;
    label.click();
    return result;
  });
  assert.ok(folded.foldable && folded.count >= 5, `every Inspector section is collapsible (${folded.count})`);
  assert.ok(folded.collapsed, 'a section folds when its label is clicked');
  assert.ok(folded.stored > 0, 'a folded section is remembered');

  // 6b. An effect row's tooltip opens what the effect does in play, from the game's own text.
  await SelectCard(page, 'core.acidSplash');
  await PickFromButton(page, '[data-node="E3"] .add-link', 'Burn');
  await SelectCard(page, 'core.strike');
  await SelectCard(page, 'core.acidSplash');
  const burnRow = page.locator(EFFECT_ROW).filter({ hasText: 'Burn' });
  const does = ((await burnRow.getAttribute('title')) || '').match(/Does:\s*(.*)/)?.[1]?.trim() || '';
  assert.ok(does.length > 0 && !/No description yet/.test(does), `an effect row says what it does (${does})`);

  // 6b. Add menu search: typing narrows the list and ranks the best name match first.
  await page.locator('[data-node="E3"] .add-link').click();
  await Pause(150);
  const search = page.locator('.menu.value-picker input');
  const all = await page.locator('.menu.value-picker .mi').count();
  await search.fill('poise dam');
  const narrowed = await page.locator('.menu.value-picker .mi').count();
  const first = (await page.locator('.menu.value-picker .mi').first().textContent()).trim();
  assert.match(first, /^Poise Damage/, 'the search picks Poise Damage for "poise dam"');
  assert.ok(narrowed > 0 && narrowed < all, `the list narrows (${narrowed} of ${all})`);
  await search.fill('');
  assert.equal(await page.locator('.menu.value-picker .mi').count(), all, 'clearing the search restores the whole list');
  await page.keyboard.press('Escape');

  // 7. A blank draft starts as the owner's Skill named/texted "New card".
  await page.locator('.tile.new-tile').filter({ hasText: 'New card' }).click();
  await page.locator('[data-template-choice="blank"]').click();
  await Pause();
  const defaults = {
    name: await currentName(page),
    text: (await page.locator('[data-node="E5"] .line-row span').first().textContent()).replace(/\.$/, ''),
    type: await FieldText(page, 'type'),
    classId: await FieldText(page, 'class'),
    rarity: await FieldText(page, 'rarity'),
    sp: await FieldText(page, 'spCost'),
    mp: await FieldText(page, 'mpCost'),
  };
  assert.deepEqual(defaults, { name: 'New card', text: 'New card', type: 'Skill', classId: 'Colorless', rarity: 'Common', sp: '1', mp: '0' }, 'a new blank draft keeps the requested Skill defaults');
  await gaps.Check('Auto-name is a per-card switch that renames the card from its convention when a status is added', async () => {
    await page.locator('.d-head .menu-button').click();
    await page.locator(MENU_ROW).filter({ hasText: /Auto-name/i }).first().click({ timeout: 1000 });
  });

  // 8. A duplicate starts auto-named with its convention name, never "(Copy)".
  await SelectCard(page, 'core.acidSplash');
  await page.locator('.d-head .menu-button').click();
  await page.locator(MENU_ROW).filter({ hasText: 'Duplicate' }).click();
  await Pause();
  const duplicateName = await currentName(page);
  assert.doesNotMatch(duplicateName, /\(Copy\)/, `the duplicate's auto name has no "(Copy)" (${duplicateName})`);
  assert.notEqual(duplicateName, 'Acid Splash', 'the duplicate takes its own convention name');
  assert.ok((await page.locator(CURRENT_TILE).innerText()).includes(duplicateName), 'the selected tile shows the duplicate name');

  // 9. Keyword and multiplier-tag rows have the multiply-instead switch; unchecking stages the flat form.
  await openPanel(page, 'Weights');
  await ShowTab(page, 'X:weights');
  const flatSwitch = await page.evaluate(async (settle) => {
    const box = document.querySelector('input.weight-mult[aria-label="retain is a multiplier"]');
    const tagBox = document.querySelector('input.weight-mult[aria-label="Counterstrike (trait:counterstrike) is a multiplier"]');
    const before = { keyword: box?.checked, tag: tagBox?.checked };
    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, settle));
    const row = box.closest('.weight-row');
    const result = {
      before,
      words: [...row.querySelectorAll('.weight-sentence > .weight-words')].map((el) => el.textContent).join('|'),
      value: row.querySelector('input.weight-input').value,
      pending: row.classList.contains('is-pending'),
      example: row.querySelector('.weight-example').textContent,
      naming: Boolean(document.querySelector('.naming-limit-group input.naming-max-chars')),
      keep: [...document.querySelectorAll('.naming-keep-item')].map((el) => el.dataset.part),
    };
    document.getElementById('btn-weights-discard').click();
    return result;
  }, DRAFT_SETTLE_MS);
  assert.deepEqual(flatSwitch.before, { keyword: true, tag: true }, 'retain and Counterstrike start as multipliers');
  assert.equal(flatSwitch.value, '0', 'switching to flat resets to the no-change value');
  assert.ok(flatSwitch.pending, 'the switch is staged');
  assert.match(flatSwitch.words, /^adds\|pts/, `the flat row reads "adds [n] pts" (${flatSwitch.words})`);
  assert.match(flatSwitch.example, /^Any card with it:/, `the flat example (${flatSwitch.example})`);
  assert.ok(flatSwitch.naming, 'the Naming group has a characters box');
  assert.deepEqual(flatSwitch.keep, ['base', 'rank', 'upgrade', 'element', 'effect', 'rarity'], 'the keep order lists every name part');

  // 10. Rename all: the dialog saves the current names, every card takes its convention name (one undo step),
  //     and Restore names > Default names puts the authored names back.
  const tileName = (id) => page.locator(TileSelector(id)).innerText();
  const authored = (await tileName('core.backstep')).includes('Backstep');
  await RunMenu(page, 'Edit', 'Generate names for all cards');
  const dialogOpen = await page.evaluate(() => document.getElementById('rename-all-modal')?.open ?? false);
  await page.evaluate(() => { document.getElementById('rename-all-set-name').value = 'Before rename'; });
  await page.evaluate(() => document.getElementById('btn-rename-all-save').click());
  await Pause();
  const renamed = !(await tileName('core.backstep')).includes('Backstep');
  await RunMenu(page, 'Edit', 'Undo');
  const undone = (await tileName('core.backstep')).includes('Backstep');
  await RunMenu(page, 'Edit', 'Redo');
  await RunMenu(page, 'Edit', 'Restore names');
  const setRows = await page.evaluate(() => [...document.querySelectorAll('#restore-names-list .name-set-row span')].map((el) => el.textContent));
  await page.evaluate(() => {
    document.querySelector('#restore-names-list input[value="default"]').click();
    document.getElementById('btn-restore-names-apply').click();
  });
  await Pause();
  assert.ok(authored, 'Backstep starts with its authored name');
  assert.ok(dialogOpen, 'Rename all asks to save the current names first');
  assert.ok(renamed, 'Rename all gives every card its convention name');
  assert.deepEqual(setRows, ['Default names', 'Before rename'], 'the saved set joins Default names in Restore names');
  assert.ok(undone, 'one undo puts every name back');
  assert.ok((await tileName('core.backstep')).includes('Backstep'), 'Restore Default names gives back the authored name');

  // 11. Generate cards (owner, 2026-11-24): the modal opens on today's Core shape, Preview shows counts and sample
  //     names, Generate with Replace generated only makes the pool beside the Core cards, and one undo restores the list.
  const generate = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const tiles = () => document.querySelectorAll('.tile.card-shape[data-tile-kind="card"]').length;
    const modal = document.getElementById('generate-cards-modal');
    const generated = async () => { document.getElementById('btn-gen-apply').click(); for (let t = 0; modal.open && t < 600; t++) await wait(100); };
    const before = tiles();
    document.getElementById('btn-generate-cards').click();
    const open = modal.open;
    const untitled = [...modal.querySelectorAll('input, select, button')].filter((el) => !el.closest('[title], [data-tip], [data-ws-tip], [data-ws-tip-title]')).map((el) => el.id || el.outerHTML.slice(0, 60));
    const sums = [...modal.querySelectorAll('[data-group] .gen-sum')].map((el) => el.textContent);
    modal.querySelector('input[name="gen-mode"][value="replaceGenerated"]').checked = true;
    document.getElementById('btn-gen-preview').click();
    const preview = document.getElementById('gen-preview');
    const sampleNames = preview.querySelectorAll('.gen-sample-names li').length;
    const previewText = preview.textContent;
    // An off-100 group shows red, and Generate scales it back to 100.
    const rare = modal.querySelector('[data-pct-rarity="rare"]');
    rare.value = String(Number(rare.value) + 10);
    rare.dispatchEvent(new Event('input', { bubbles: true }));
    const red = modal.querySelector('[data-sum="rarity"]').classList.contains('is-off');
    await generated();
    const toastText = document.getElementById('studio-toast')?.textContent
      || [...document.querySelectorAll('.toast-stack > *')].map((el) => el.textContent).join(' ');
    const after = tiles();
    const generatedCount = document.querySelectorAll('.tile.card-shape[data-tile-id^="gen."]').length;
    const closed = !modal.open;
    // Generate again with Replace generated only: the generated cards are rebuilt, not added twice.
    document.getElementById('btn-generate-cards').click();
    const remembered = modal.querySelector('[data-sum="rarity"]').textContent;
    await generated();
    const again = tiles();
    document.getElementById('btn-undo').click();
    await wait(400);
    document.getElementById('btn-undo').click();
    await wait(400);
    return { before, open, untitled, sums, sampleNames, previewText, red, toastText, after, generated: generatedCount, closed, remembered, again, undone: tiles(), genLeft: document.querySelectorAll('.tile.card-shape[data-tile-id^="gen."]').length };
  });
  assert.ok(generate.open, 'Generate cards opens its modal');
  assert.deepEqual(generate.untitled, [], 'every control in the modal has a tooltip');
  assert.ok(generate.sums.length >= 7 && generate.sums.every((t) => t === 'Total 100%'), `the default percent groups add up to 100 (${generate.sums})`);
  assert.equal(generate.sampleNames, 8, 'Preview shows 8 sample names');
  assert.match(generate.previewText, new RegExp(CORE_POOL_SIZE + ' cards[\\s\\S]*Rarity:[\\s\\S]*Rank:[\\s\\S]*School:'), 'Preview shows counts by rarity, rank and school');
  assert.ok(generate.red, 'a group that does not add up to 100 shows its total in red');
  assert.ok(generate.closed, 'Generate closes the modal');
  const exactCount = Number(generate.toastText.match(/(\d+) at their exact CP/)?.[1]);
  assert.ok(exactCount >= 90, `most generated cards show their exact target CP in the studio (${generate.toastText})`);
  assert.equal(generate.generated, CORE_POOL_SIZE, 'the default generated pool matches current Core membership');
  assert.equal(generate.after, generate.before + CORE_POOL_SIZE, 'Replace generated only keeps the Core cards');
  assert.equal(generate.remembered, 'Total 100%', 'the modal reopens on the last (normalised) settings');
  assert.equal(generate.again, generate.after, 'a second Replace generated only rebuilds the generated cards instead of adding more');
  assert.equal(generate.undone, generate.before, 'undo puts the card list back');
  assert.equal(generate.genLeft, 0, 'no generated card is left after undo');

  // 11b. School counts that need more magic cards than the camp counts give turn martial cards magic, and Preview says so.
  const schoolNote = await page.evaluate(() => {
    const modal = document.getElementById('generate-cards-modal');
    document.getElementById('btn-generate-cards').click();
    for (const el of modal.querySelectorAll('[data-count-school], [data-count-camp]')) el.value = '';
    modal.querySelector('[data-count-school="fire"]').value = '6';
    modal.querySelector('[data-count-school="frost"]').value = '4';
    modal.querySelector('[data-count-camp="martial"]').value = '10';
    document.getElementById('btn-gen-preview').click();
    const text = document.getElementById('gen-preview').textContent;
    modal.close('cancel');
    return text;
  });
  assert.match(schoolNote, /10 martial cards became magic to fit the school counts/, 'Preview reports martial cards made magic');

  // 12. At 390 x 844 the menus fold into the burger. Keyboard only: burger, Enter opens the menu,
  // Enter on a row runs it, and focus returns to the burger.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await OpenStudio(phone, server.url);
  const fileButton = phone.locator('#btn-burger');
  await fileButton.focus();
  await phone.keyboard.press('Enter');
  assert.ok(await phone.locator(MENU_ROW).first().isVisible(), 'Enter on the burger opens the menu');
  await phone.keyboard.press('Enter');
  assert.equal(await phone.evaluate(() => document.activeElement?.textContent.trim()), '☰', 'after the menu row runs focus is back on the burger');
  await phone.close();

  assert.deepEqual(pageErrors, [], 'no uncaught errors while editing');
  await page.evaluate((key) => localStorage.removeItem(key), DRAFT_KEY);
  await page.close();
  const found = gaps.Report();
  console.log(`score-studio browser: ${found.length ? `${found.length} workspace gap(s)` : 'ok'}; native cards and draft restore evidence: ${evidence}`);
  process.exitCode = found.length ? 1 : 0;
} finally {
  await browser.close();
  await server.close?.();
}
process.exit(process.exitCode ?? 0);
