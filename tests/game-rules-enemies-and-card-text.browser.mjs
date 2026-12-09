// Real browser verification for Game Rules layout (Enemies, Enemy cards, Card pools)
// and inline Card Text editing in the Card Inspector. Labels, panel titles, and tier counts
// are read dynamically from live Studio JSON configs.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';
import CONTENT_EDITOR_CFG from '../tools/score-studio/contentEditor/contentEditor.json' with { type: 'json' };
import ENEMIES_CFG from '../tools/score-studio/contentEditor/enemiesSection.json' with { type: 'json' };
import INSPECTOR_TEXT from '../tools/score-studio/studioText/workspaceInspector.json' with { type: 'json' };
import CFG from './fixtures/game-rules-enemies-and-card-text.json' with { type: 'json' };

const {
    cardText: CARD_TEXT,
    env: ENV,
    events: EVENTS,
    flags: FLAGS,
    keys: KEYS,
    menuText: MENU_TEXT,
    messages: MSG,
    numbers: NUMS,
    pagePath: STUDIO_PAGE,
    screenshots: SHOTS,
    sectionIds: SECTION_IDS,
    selectors: SEL,
    states: STATES,
    strings: STR,
    viewport: VIEWPORT,
} = CFG;

const VIEW_RE = new RegExp(MENU_TEXT.viewPattern);
const SCREENSHOT_DIR = process.env[ENV.screenshotDir] || STR.empty;
const ENEMY_TEXT = ENEMIES_CFG.text;
const EXPECTED_TIER_COUNT = ENEMIES_CFG.tiers.length;
const EXPECTED_CUSTOM_MODE = INSPECTOR_TEXT.text.custom;

function sectionLabelOf(sectionId)
{
    const found = CONTENT_EDITOR_CFG.sections.find((section) => section?.id === sectionId);
    return found?.label || sectionId;
}

async function pickSection(page, name)
{
    const input = page.locator(SEL.searchInput);
    await input.click();
    await input.fill(name);
    await Pause(NUMS.pauseComboMs);
    await input.press(KEYS.enter);
    await Pause(NUMS.pauseSectionMs);
}

const { server, browser } = await LaunchStudio();
try
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    const pageErrors = [];
    page.on(EVENTS.pageError, (error) =>
    {
        pageErrors.push(String(error));
    });

    await page.goto(server.origin + STUDIO_PAGE);
    await page.waitForSelector(Settings.pages.readySelector);
    await Pause(NUMS.pauseBootMs);

    const textArea = page.locator(SEL.cardTextArea).first();
    await textArea.waitFor({ state: STATES.visible, timeout: NUMS.waitTimeoutMs });
    await textArea.scrollIntoViewIfNeeded();
    await textArea.fill(CARD_TEXT.sample);
    await Pause(NUMS.pauseInputMs);
    assert.equal(await textArea.inputValue(), CARD_TEXT.sample, MSG.cardTextEditable);
    const modeBox = page.locator(SEL.cardTextModeBox).first();
    const modeLabel = await page.locator(SEL.cardTextMode).first().innerText();
    assert.equal(modeLabel.trim(), EXPECTED_CUSTOM_MODE, MSG.cardTextModeCustom);
    assert.equal(await modeBox.isChecked(), true, MSG.cardTextModeCustom);
    if (SCREENSHOT_DIR)
    {
        await Pause(NUMS.pauseShortMs);
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.cardText) });
    }

    await page.locator(SEL.menuButton, { hasText: VIEW_RE }).first().click();
    await Pause(NUMS.pauseMenuMs);
    await page.locator(SEL.menuItem, { hasText: MENU_TEXT.gameRules }).first().click();
    await page.waitForSelector(SEL.searchCombo);
    await Pause(NUMS.pauseOpenMs);

    await pickSection(page, sectionLabelOf(SECTION_IDS.enemies));
    await page.waitForSelector(SEL.enemiesRoot);
    await Pause(NUMS.pauseRenderMs);

    assert.equal(await page.locator(SEL.impact).isVisible(), FLAGS.no, MSG.impactHidden);
    const bodyBox = await page.locator(SEL.body).boundingBox();
    const cardBox = await page.locator(SEL.openCard).first().boundingBox();
    assert.ok(cardBox.width >= bodyBox.width - NUMS.fullWidthTolerancePx, MSG.enemiesFullWidth);

    const headBox = await page.locator(SEL.openFormHead).boundingBox();
    const usedLoc = page.locator(SEL.openWhereUsed);
    if (await usedLoc.isVisible())
    {
        const usedBox = await usedLoc.boundingBox();
        const tol = NUMS.overlapTolerancePx;
        const overlaps = !(
            usedBox.x >= headBox.x + headBox.width - tol
            || headBox.x >= usedBox.x + usedBox.width - tol
            || usedBox.y >= headBox.y + headBox.height - tol
            || headBox.y >= usedBox.y + usedBox.height - tol
        );
        assert.equal(overlaps, FLAGS.no, MSG.whereUsedNoOverlap);
    }

    assert.ok(await page.locator(SEL.artFrame).isVisible(), MSG.artVisible);
    assert.equal(await page.locator(SEL.tierBtn).count(), EXPECTED_TIER_COUNT, MSG.tiersPresent);
    assert.ok(await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionStats }).isVisible());
    assert.ok(await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionPlacement }).isVisible());
    assert.ok(await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionDrops }).isVisible());
    assert.ok(await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionDeck }).isVisible());
    assert.ok(await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionFeatures }).isVisible());

    if (SCREENSHOT_DIR)
    {
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.enemiesTop) });
        await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionPlacement }).scrollIntoViewIfNeeded();
        await Pause(NUMS.pauseShotMs);
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.enemiesPlacementDrops) });
        await page.locator(SEL.enemyCard, { hasText: ENEMY_TEXT.sectionDeck }).scrollIntoViewIfNeeded();
        await Pause(NUMS.pauseShotMs);
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.enemiesDeckFeatures) });
    }

    await pickSection(page, sectionLabelOf(SECTION_IDS.enemyCards));
    await page.waitForSelector(SEL.openFormBody);
    await Pause(NUMS.pauseSwitchMs);
    const nameInputBox = await page.locator(SEL.openFirstInput).first().boundingBox();
    assert.ok(nameInputBox.width >= NUMS.minInputWidthPx, MSG.enemyCardInputWide);
    assert.ok(await page.locator(SEL.openSublabels).count() > NUMS.zero, MSG.effectsLabeled);
    if (SCREENSHOT_DIR)
    {
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.enemyCards) });
    }

    await pickSection(page, sectionLabelOf(SECTION_IDS.cardPools));
    await page.waitForSelector(SEL.openFormBody);
    await Pause(NUMS.pauseSwitchMs);
    const poolCardBox = await page.locator(SEL.openCard).first().boundingBox();
    assert.ok(poolCardBox.width >= bodyBox.width - NUMS.fullWidthTolerancePx, MSG.cardPoolsFullWidth);
    if (SCREENSHOT_DIR)
    {
        await page.screenshot({ path: join(SCREENSHOT_DIR, SHOTS.cardPools) });
    }

    assert.deepEqual(pageErrors, [], [MSG.noPageErrors, pageErrors.join(STR.errorSep)].join(STR.labelSep));
    console.log(MSG.pass);
}
finally
{
    await browser.close();
    server.stop();
}
