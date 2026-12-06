// Usage: STUDIO_PAGE=tools/score-studio/workspace.html PLAYWRIGHT_MODULE=/path/to/playwright CHROME=/path/to/chrome
//   node tests/score-studio-comparison.browser.mjs
// Real browser regression for staged comparisons, compact navigation and exact delete/Undo
// references.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../tools/serve.mjs';
import { RouteStudioPatches } from './helpers/score-studio-route-patch.mjs';
import { scoring } from '../src/content/generated/scoring.js';
import { GenerateSubclassCatalog } from '../src/model/subclassCardGenerator.js';
import storageConfig from '../tools/score-studio/studio/config/storage.json' with { type: 'json' };

const FIXTURE_PATH = 'tests/fixtures/score-studio-comparison.json';
const FACTS_FILE = 'facts.json';
const ID_TOKEN = '{id}';
const MENU_TOKEN = '{menu}';
const ITEM_TOKEN = '{item}';
const JSON_INDENT = 2;
const PASS_MESSAGE = 'PASS compact comparison, actual mechanics, versions, items, '
    + 'staged Apply/Undo and generated deletion.';
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const STUDIO_PAGE = process.env.STUDIO_PAGE ?? fixture.pages.studio;
const selectors = fixture.selectors;
// Test-only access to module bindings, appended to the module that boots the page.
const comparisonPatches = [
    {
        find: fixture.patch.find,
        append: readFileSync(fixture.patch.bodyFile, 'utf8'),
    },
];
const playwrightModule = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = createRequire(import.meta.url)(playwrightModule);

function cardSelector(name, id)
{
    return selectors[name].replace(ID_TOKEN, id);
}

async function runMenuRow(page, row)
{
    await page.locator(selectors.menuButton.replace(MENU_TOKEN, row.menu)).click();
    await page.locator(selectors.menuItem.replace(ITEM_TOKEN, row.item)).first().click();
}

function seededCards()
{
    const { base, ids, secondName } = fixture.cards;
    return ids.map((id, index) => (
        {
            ...structuredClone(base),
            id,
            name: index
                ? secondName
                : base.name,
        }
    ));
}

// The dialog states its own before value (11 on the workspace card, 8 on the bare face).
function damageChangePattern()
{
    return /Damage: (\d+) → (?!\1(?:\s|$))\d+/;
}

function cpPattern(cp)
{
    return new RegExp(`CP ${cp}(?:\\s|$)`);
}

// Browser plugin not available; use private Playwright contexts with shipped weights.
const targetRank = fixture.run.targetRank;
const targetCp = (targetRank - 1) * scoring.rank.width + 1;
const evidence = await mkdtemp(join(tmpdir(), fixture.browser.evidencePrefix));
const server = await serve(
    {
        root: process.cwd(),
        port: 0,
        open: false,
        quiet: true,
    },
);
const browser = await chromium.launch(
    {
        executablePath: process.env.CHROME || undefined,
        args: fixture.browser.args,
    },
);
const cards = seededCards();
const facts = [];

async function seedDraft(page)
{
    await page.addInitScript(
        ({ storageKey, scoring, cards }) => localStorage.setItem(
            storageKey,
            JSON.stringify(
                {
                    scoring,
                    customCards: cards,
                },
            ),
        ),
        {
            storageKey: storageConfig.keys.draft,
            scoring,
            cards,
        },
    );
}

async function openSeededStudio(viewport, errors)
{
    const page = await browser.newPage(
        {
            viewport,
            reducedMotion: fixture.browser.reducedMotion,
        },
    );
    page.on('pageerror', error => errors.push(error.message));
    // Test instrumentation is served only to this private context; production source stays private.
    await RouteStudioPatches(page, comparisonPatches);
    await seedDraft(page);
    await page.goto(`${server.url}${STUDIO_PAGE}`, { waitUntil: 'domcontentloaded' });
    await page.locator(cardSelector('cardTile', cards[0].id))
        .waitFor({ timeout: fixture.run.studioReadyTimeoutMs });
    return page;
}

async function waitForVariation(page, label)
{
    await page.waitForFunction(
        ({ selector, text }) => document.querySelector(selector).textContent.includes(text),
        {
            selector: selectors.variationPosition,
            text: label,
        },
    );
}

async function openRebalanceForFirstCard(page)
{
    await page.locator(cardSelector('cardTile', cards[0].id)).hover();
    await page.locator(cardSelector('cardSelection', cards[0].id)).check();
    const before = await page.evaluate(() => __comparisonQa.capture());
    const original = await page.evaluate(id => __comparisonQa.measure(id), cards[0].id);
    await runMenuRow(page, fixture.menus.quickBalanceCards);
    await page.locator(selectors.rebalanceModal).waitFor();
    assert.equal(
        await page.locator(selectors.navigation).isVisible(),
        false,
        'one card without history has no empty navigation row',
    );
    assert.equal(await page.locator(selectors.cardBeforeFace).count(), 1);
    return {
        before,
        original,
    };
}

async function setTargetAndPreview(page)
{
    await page.locator(selectors.targetRank).selectOption(String(targetRank));
    await page.locator(selectors.targetCp).fill(String(targetCp));
    await page.locator(selectors.costsSummary).click();
    await page.locator(selectors.staminaCost).fill(fixture.run.zeroCost);
    await page.locator(selectors.manaCost).fill(fixture.run.zeroCost);
    await page.locator(selectors.costsSummary).click();
    await page.locator(selectors.generateNames).check();
    await page.locator(selectors.preview).click();
    await waitForVariation(page, fixture.labels.firstVariation);
}

async function checkPreview(page, original, before)
{
    assert.match(
        await page.locator(selectors.diff).innerText(),
        damageChangePattern(),
        'preview shows a real damage change under shipped weights',
    );
    assert.match(await page.locator(selectors.beforeMetrics).innerText(), cpPattern(original.cp));
    assert.match(
        await page.locator(selectors.afterMetrics).innerText(),
        cpPattern(targetCp),
        'preview reaches the requested CP in the real Rank 3 band',
    );
    assert.equal(await page.locator(selectors.cardNavigation).isVisible(), false);
    assert.equal(await page.locator(selectors.versionNavigation).isVisible(), true);
    assert.deepEqual(
        await page.evaluate(() => __comparisonQa.capture()),
        before,
        'preview does not mutate draft or pins',
    );
}

async function walkVariations(page, original)
{
    await page.locator(selectors.revert).click();
    assert.match(await page.locator(selectors.variationPosition).innerText(), /Original/);
    assert.equal(
        await page.locator(selectors.versionNavigation).isVisible(),
        true,
        'reverting keeps history reachable',
    );
    await page.locator(selectors.nextVariation).click();
    assert.match(
        await page.locator(selectors.diff).innerText(),
        damageChangePattern(),
        'preview shows a real damage change under shipped weights',
    );
    await page.locator(selectors.reroll).click();
    await waitForVariation(page, fixture.labels.secondVariation);
    await page.locator(selectors.previousVariation).click();
    await page.locator(selectors.rebalanceBody).evaluate(node =>
    {
        node.scrollTop = 0;
    });
}

// Runs in the page, so it takes the selectors as its argument.
function measureDialog(names)
{
    const box = selector =>
    {
        const bounds = document.querySelector(selector).getBoundingClientRect();
        const { x, y, width, height, bottom, right } = bounds;
        return {
            x,
            y,
            width,
            height,
            bottom,
            right,
        };
    };
    return {
        dialog: box(names.rebalancePanel),
        header: box(names.rebalanceHeader),
        footer: box(names.rebalanceFooter),
        summary: box(names.rebalanceSummary),
        body: box(names.rebalanceBody),
        overflow: document.documentElement.scrollWidth > innerWidth,
    };
}

function checkDialogFits(geometry, viewport)
{
    const tolerance = fixture.run.geometryTolerance;
    assert.equal(geometry.overflow, false);
    assert.ok(
        geometry.header.bottom <= geometry.body.y + tolerance
            && geometry.body.bottom <= geometry.footer.y + tolerance,
    );
    assert.ok(geometry.footer.bottom <= viewport.height && geometry.dialog.right <= viewport.width);
    assert.ok(
        geometry.summary.y >= geometry.body.y && geometry.summary.y < geometry.footer.y,
        'actual changes visible in first modal viewport',
    );
    if (viewport.width > fixture.run.desktopMinWidth)
    {
        assert.ok(
            geometry.dialog.height <= fixture.run.desktopMaxDialogHeight,
            'desktop avoids blank filler below full cards',
        );
    }
}

async function checkGeometry(page, viewport)
{
    const geometry = await page.evaluate(measureDialog, selectors);
    checkDialogFits(geometry, viewport);
    await page.screenshot({ path: join(evidence, `${viewport.width}x${viewport.height}.png`) });
    facts.push(
        {
            viewport,
            geometry,
            diff: await page.locator(selectors.diff).innerText(),
        },
    );
}

function firstCard(snapshot)
{
    return snapshot.cards.find(card => card.id === cards[0].id);
}

function otherCards(snapshot)
{
    return snapshot.cards.filter(card => card.id !== cards[0].id);
}

async function applyAndUndo(page, original, before)
{
    await page.locator(selectors.apply).click();
    await page.waitForFunction(
        selector => !document.querySelector(selector).open,
        selectors.rebalanceModal,
    );
    const applied = await page.evaluate(() => __comparisonQa.capture());
    assert.notDeepEqual(firstCard(applied).effects, firstCard(before).effects);
    const appliedMetrics = await page.evaluate(id => __comparisonQa.measure(id), cards[0].id);
    assert.equal(appliedMetrics.cp, targetCp);
    assert.equal(appliedMetrics.rank, targetRank);
    assert.notEqual(appliedMetrics.damage, original.damage);
    assert.deepEqual(
        otherCards(applied),
        otherCards(before),
        'unselected cards remain byte-equivalent',
    );
    await page.locator(selectors.undo).evaluate(node => node.click());
    assert.deepEqual(
        await page.evaluate(() => __comparisonQa.capture()),
        before,
        'one Undo restores applied card, scoring and baseline ranks',
    );
}

async function checkTwoCardNavigation(page)
{
    for (const card of cards)
    {
        await page.locator(cardSelector('cardTile', card.id)).hover();
        await page.locator(cardSelector('cardSelection', card.id)).check();
    }
    await runMenuRow(page, fixture.menus.quickBalanceCards);
    await page.locator(selectors.rebalanceModal).waitFor();
    assert.equal(await page.locator(selectors.cardNavigation).isVisible(), true);
    await page.locator(selectors.nextCard).click();
    assert.match(await page.locator(selectors.cardPosition).innerText(), /2 of 2/);
    await page.locator(selectors.rebalanceCancel).click();
}

async function checkItemRebalance(page)
{
    await runMenuRow(page, fixture.menus.quickBalanceItems);
    await page.locator(selectors.rebalanceModal).waitFor();
    await page.locator(selectors.scope).selectOption(fixture.run.currentScope);
    const nextCard = page.locator(selectors.nextCard);
    assert.equal(await nextCard.getAttribute('aria-label'), fixture.labels.nextItem);
    assert.equal(await nextCard.getAttribute('title'), fixture.labels.nextItem);
    assert.equal(await page.locator(selectors.effectsSection).isVisible(), false);
    assert.equal(await page.locator(selectors.navigation).isVisible(), false);
    const itemFaces = page.locator(selectors.cardBefore).locator(selectors.itemFaces);
    assert.ok(await itemFaces.count());
    await page.locator(selectors.rebalanceCancel).click();
}

async function runViewport(viewport)
{
    const errors = [];
    const page = await openSeededStudio(viewport, errors);
    const { before, original } = await openRebalanceForFirstCard(page);
    await setTargetAndPreview(page);
    await checkPreview(page, original, before);
    await walkVariations(page, original);
    await checkGeometry(page, viewport);
    await applyAndUndo(page, original, before);
    await checkTwoCardNavigation(page);
    await checkItemRebalance(page);
    assert.deepEqual(errors, []);
    await page.close();
}

async function loadGeneratedCatalog(page, catalog)
{
    const { fileName, mimeType } = fixture.catalog;
    await RouteStudioPatches(page, comparisonPatches);
    await page.addInitScript(seed =>
    {
        globalThis.__comparisonSeed = seed;
    }, fixture.seed);
    await page.goto(`${server.url}${STUDIO_PAGE}`);
    await page.locator(selectors.anyCardTile)
        .first()
        .waitFor({ timeout: fixture.run.studioReadyTimeoutMs });
    await page.locator(selectors.subclassCatalogInput).setInputFiles(
        {
            name: fileName,
            mimeType,
            buffer: Buffer.from(JSON.stringify(catalog)),
        },
    );
}

async function checkDeleteCleansReferences(after, id)
{
    assert.equal(after.cards.some(card => card.id === id), false);
    assert.equal(after.customDecks.some(deck => deck.cardIds?.includes(id)), false);
    assert.equal(after.subclassCatalog.lists.some(list => list.cardIds.includes(id)), false);
    assert.equal(after.baselineRanks[id], undefined);
    assert.equal(after.scoring.overrides[id], undefined);
    const { currentSubclassCatalog } = await import('../tools/score-studio/subclassCatalog.js');
    assert.equal(currentSubclassCatalog(after).cards.length, fixture.catalog.cardCount - 1);
    return currentSubclassCatalog;
}

// A generated card's inspector Delete must clean all list references, pins and baseline state,
// then Undo exactly.
async function runDeleteRegression()
{
    const catalog = GenerateSubclassCatalog(
        {
            subclassIds: fixture.catalog.subclassIds,
            seed: fixture.catalog.seed,
        },
        { scoring },
    );
    assert.equal(catalog.cards.length, fixture.catalog.cardCount);
    const page = await browser.newPage({ viewport: fixture.deleteViewport });
    await loadGeneratedCatalog(page, catalog);
    const id = catalog.cards[0].id;
    await page.locator(cardSelector('cardTile', id)).waitFor();
    await page.locator(selectors.subclassCatalogModal).evaluate(node => node.close());
    await page.locator(cardSelector('cardTile', id)).click();
    await page.evaluate(id => __comparisonQa.seed(id), id);
    const before = await page.evaluate(() => __comparisonQa.capture());
    await page.locator(selectors.deleteCard).evaluate(node => node.click());
    const after = await page.evaluate(() => __comparisonQa.capture());
    const currentSubclassCatalog = await checkDeleteCleansReferences(after, id);
    await page.locator(selectors.undo).evaluate(node => node.click());
    assert.deepEqual(
        await page.evaluate(() => __comparisonQa.capture()),
        before,
        'delete Undo restores exact cards/decks/catalog/scoring/baselineRanks',
    );
    const restored = await page.evaluate(() => __comparisonQa.capture());
    assert.equal(currentSubclassCatalog(restored).cards.length, fixture.catalog.cardCount);
    await page.goto(`${server.url}${fixture.pages.componentCatalog}`);
    await page.locator(selectors.componentComposition).waitFor();
    await page.close();
}

try
{
    for (const viewport of fixture.viewports)
    {
        await runViewport(viewport);
    }
    await runDeleteRegression();
    await writeFile(join(evidence, FACTS_FILE), JSON.stringify(facts, null, JSON_INDENT));
    console.log(`${PASS_MESSAGE} Evidence: ${evidence}`);
}
finally
{
    await browser.close();
    await new Promise(resolve => server.server.close(resolve));
}
