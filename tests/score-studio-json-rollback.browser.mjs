// STUDIO_PAGE=tools/score-studio/workspace.html (until index.html is the workspace page).
// Run the real Score Studio page in a private Chromium context.
// PLAYWRIGHT_MODULE and CHROME may point to existing local installations.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../tools/serve.mjs';
import { RouteStudioPatches } from './helpers/score-studio-route-patch.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const SETTLE_MS = 3000;
const SCORE_SUMMARY = '.d-head';
const STUDIO_PAGE = process.env.STUDIO_PAGE ?? 'tools/score-studio/index.html';
const evidence = await mkdtemp(join(tmpdir(), 'score-studio-json-rollback-'));
const server = await serve({ root: process.cwd(), port: 0, open: false, quiet: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const failures = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // Test-only access to actual module bindings, using the existing browser QA pattern.
  const hook = `
      (() => {
        const inspector = RenderInspector, sync = SyncAllViews;
        let fixtureIds = null;
        globalThis.__jsonRollbackQa = {
          capture() { return { snapshot: SnapshotState(), undo: [...state.undoStack], redo: [...state.redoStack],
            autoText: document.getElementById('toggle-auto-text').checked, storedAutoText: localStorage.getItem(AUTO_TEXT_KEY),
            undoDisabled: document.getElementById('btn-undo').disabled, redoDisabled: document.getElementById('btn-redo').disabled }; },
          seed(undoCount, redoCount) {
            __rollbackSetRenderInspector(inspector); __rollbackSetSyncAllViews(sync);
            const ids = fixtureIds ||= [...registries.cards.ids()].filter(id => state.cards.some(card => card.id === id)).slice(0, 2);
            state.cards = ids.map((id, index) => ({ id, name: index ? 'Other manual name' : 'Before', class: 'reaver',
              type: 'skill', rarity: 'common', cost: 1, staminaCost: 1, manaCost: 0, costRule: 'fixed', icon: 'skill',
              tags: ['camp:physical', 'classification.skill'], kindIds: ['classification.skill'], keywords: [],
              effects: [{ op: 'block', target: 'self', amount: 3 }], textTemplate: 'Gain {block} Block.',
              _autoName: false, _autoText: false, _edited: true }));
            state.selectedCardId = ids[0]; state.items = []; state.selectedItemKey = null;
            state.customClasses = []; state.customDecks = []; state.subclassCatalog = null;
            state.baselineRanks = {}; state.artLayers = { version: 1, layers: [] };
            state.itemArtLayers = { version: 1, layers: [] };
            document.getElementById('toggle-auto-text').checked = true; WriteStoredJson(AUTO_TEXT_KEY, true);
            SyncAllViews();
            const snapshot = JSON.parse(SnapshotState());
            const point = name => { const copy = structuredClone(snapshot); copy.cards[0].name = name; return JSON.stringify(copy); };
            state.undoStack = Array.from({ length: undoCount }, (_, i) => point('Undo ' + i));
            state.redoStack = Array.from({ length: redoCount }, (_, i) => point('Redo ' + i));
            UpdateUndoButtons(); clearTimeout(StudioUi.draftTimer); StudioUi.draftPending = false; globalThis.__studioHistoryPushes = 0;
            return this.capture();
          },
          apply(changes, failure = '') {
            __rollbackCardJson.open(state.selectedCardId);
            const next = JSON.parse(StudioUi.cardJsonDialog.querySelector('#card-json-text').value);
            Object.assign(next, changes);
            StudioUi.cardJsonDialog.querySelector('#card-json-text').value = JSON.stringify(next);
            let renderFailed = false;
            if (failure) __rollbackSetRenderInspector(() => { if (!renderFailed) { renderFailed = true; throw new Error('controlled late render failure'); } return inspector(); });
            if (failure === 'both') __rollbackSetSyncAllViews(() => { throw new Error('controlled rollback render failure'); });
            let escaped = null;
            try { __rollbackCardJson.apply(); } catch (error) { escaped = error.message; }
            finally { __rollbackSetRenderInspector(inspector); __rollbackSetSyncAllViews(sync); }
            const result = { ...this.capture(), pushes: globalThis.__studioHistoryPushes, escaped, error: StudioUi.cardJsonDialog.querySelector('#card-json-error').textContent,
              dialogOpen: StudioUi.cardJsonDialog.open, card: structuredClone(state.cards[0]) };
            if (StudioUi.cardJsonDialog.open) StudioUi.cardJsonDialog.close();
            return result;
          },
          showInvalid() {
            __rollbackCardJson.open(state.selectedCardId);
            const next = JSON.parse(StudioUi.cardJsonDialog.querySelector('#card-json-text').value);
            next.textTemplate = {};
            StudioUi.cardJsonDialog.querySelector('#card-json-text').value = JSON.stringify(next, null, 2);
            __rollbackCardJson.apply();
            return { ...this.capture(), error: StudioUi.cardJsonDialog.querySelector('#card-json-error').textContent };
          },
          custom() {
            const def = { ...state.cards[0], id: 'custom.json-rollback', _custom: true };
            state.cards = [def]; state.selectedCardId = def.id;
            const score = __rollbackInGameScore(def), menu = CardMenuActions();
            RenderInspector();
            return { score, reset: menu.find(row => row.label === 'Reset to default').enabled };
          },
          existing() {
            const def = state.cards[0], score = __rollbackInGameScore(def), menu = CardMenuActions();
            return { score, reset: menu.find(row => row.label === 'Reset to default').enabled };
          },
        };
      })();
    `;
  // Outside their own modules these renderers are imports, so the hook swaps them where they live.
  const inspectorSetter = 'globalThis.__rollbackSetRenderInspector = replacement => { RenderInspector = replacement; };';
  const inGameScore = 'globalThis.__rollbackInGameScore = InGameScore;';
  const syncSetter = 'globalThis.__rollbackSetSyncAllViews = replacement => { SyncAllViews = replacement; };';
  const cardJson = 'globalThis.__rollbackCardJson = { open: OpenCardJson, apply: ApplyCardJson };';
  // Counts every undo point, wherever PushHistory is called from.
  const countPushes = 'globalThis.__studioHistoryPushes = (globalThis.__studioHistoryPushes || 0) + 1;';
  const pushHistoryStart = 'export function PushHistory()\n{\n';
  await RouteStudioPatches(page, [
    { find: '\nBootStudio();\n', append: hook },
    { find: 'export function RenderInspector()', append: inspectorSetter },
    { find: 'export function SyncAllViews()', append: syncSetter },
    { find: 'export function InGameScore(def)', append: inGameScore },
    { find: 'export function ApplyCardJson()', append: cardJson },
    { find: pushHistoryStart, replace: pushHistoryStart + countPushes + '\n' },
  ]);
  await page.goto(server.url + STUDIO_PAGE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => globalThis.__jsonRollbackQa && document.querySelector('[data-workspace-ready]') && document.querySelectorAll('.tile.card-shape').length > 0, null, { timeout: 120000 });
  await page.waitForTimeout(SETTLE_MS);
  await page.evaluate(() => __jsonRollbackQa.seed(2, 2));
  await page.waitForTimeout(SETTLE_MS);
  const run = async (name, fn) => {
    try { await fn(); console.log('PASS ' + name); }
    catch (error) { failures.push({ name, error: error.message.slice(0, 1400) }); console.log('FAIL ' + name + ': ' + error.message.slice(0, 300)); }
  };
  const seed = (undo = 2, redo = 2) => page.evaluate(([a, b]) => __jsonRollbackQa.seed(a, b), [undo, redo]);
  const apply = (changes, failure) => page.evaluate(([a, b]) => __jsonRollbackQa.apply(a, b), [changes, failure]);
  const unchanged = (after, before) => { for (const key of Object.keys(before)) assert.deepEqual(after[key], before[key], key); };

  await run('invalid optional text is refused before mutation or history writes', async () => {
    for (const textTemplate of [{}, [], 4, null]) {
      const before = await seed(40, 2), after = await apply({ textTemplate });
      assert.equal(after.pushes, 0);
      assert.match(after.error, /textTemplate.*text|string/i);
      assert.equal(after.dialogOpen, true); assert.equal(after.escaped, null); unchanged(after, before);
    }
  });
  await run('a late failed apply retains all available Redo entries and buttons', async () => {
    const before = await seed(2, 3), after = await apply({ name: 'Changed', textTemplate: 'Manual replacement' }, 'live');
    assert.equal(after.escaped, null); assert.match(after.error, /Not applied: controlled late render failure/);
    unchanged(after, before);
  });
  await run('a late failed apply retains the complete ordered 40-entry Undo history', async () => {
    const before = await seed(40, 0), after = await apply({ name: 'Changed', textTemplate: 'Manual replacement' }, 'live');
    assert.equal(after.escaped, null); assert.equal(after.undo.length, 40); unchanged(after, before);
  });
  await run('rollback render failure still restores all cards, history, Auto-text storage and buttons', async () => {
    const before = await seed(40, 3), after = await apply({ name: 'Changed', textTemplate: 'Manual replacement' }, 'both');
    assert.equal(after.escaped, null); assert.match(after.error, /Not applied: controlled late render failure/); unchanged(after, before);
  });
  await run('valid JSON adds exactly one Undo point and clears Redo normally', async () => {
    const before = await seed(2, 3), after = await apply({ name: 'JSON name', textTemplate: 'Manual replacement' });
    assert.equal(after.escaped, null); assert.equal(after.error, ''); assert.equal(after.dialogOpen, false); assert.equal(after.pushes, 1);
    assert.deepEqual(after.undo, [...before.undo, before.snapshot]); assert.deepEqual(after.redo, []);
    assert.equal(after.card.name, 'JSON name'); assert.equal(after.card.textTemplate, 'Manual replacement');
    assert.equal(after.card._autoName, false); assert.equal(after.card._autoText, false);
    assert.equal(after.autoText, false); assert.equal(after.storedAutoText, 'false'); assert.equal(after.redoDisabled, true);
  });
  await run('custom card comparisons and menu are safe; existing cards keep default comparison and reset', async () => {
    await seed();
    const existing = await page.evaluate(() => __jsonRollbackQa.existing());
    assert.ok(Number.isFinite(existing.score.cp)); assert.equal(existing.reset, true);
    const custom = await page.evaluate(() => __jsonRollbackQa.custom());
    assert.equal(custom.score, null); assert.equal(custom.reset, false);
    await page.waitForTimeout(SETTLE_MS);
    assert.match(await page.locator(SCORE_SUMMARY).first().textContent(), /CP/);
  });
  if (!failures.length) for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await seed(40, 3);
    await page.waitForTimeout(SETTLE_MS);
    const before = await seed(40, 3), shown = await page.evaluate(() => __jsonRollbackQa.showInvalid());
    unchanged(shown, before); assert.match(shown.error, /textTemplate.*text/);
    await page.screenshot({ path: join(evidence, 'json-validation-' + viewport.width + 'x' + viewport.height + '.png') });
    await page.locator('[data-json-close]').click();
  }
  console.log(JSON.stringify({ cases: 6, passed: 6 - failures.length, failures, evidence }));
  assert.deepEqual(failures, []);
} finally { await browser.close(); await new Promise(resolve => server.server.close(resolve)); }
