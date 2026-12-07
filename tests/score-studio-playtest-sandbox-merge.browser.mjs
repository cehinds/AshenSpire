// Real browser check of the merged Playtest + Sandbox experience:
// 1. Legacy X:sandbox is absent from View -> Other windows and the '+' New Tab menu.
// 2. Tools -> Open combat simulator routes to Playtest (J) and expands the Sandbox bar.
// 3. Slots A/B, Class picker, Enemy picker, Edited card first, and Start custom fight launch
//    the real in-game fight with the customized fightSetup URL and live controls enabled.
import assert from 'node:assert/strict';
import {
    GameFrame,
    LaunchStudio,
    Pause,
} from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';
const VIEWPORT = { width: 1280, height: 800 };
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';
const FRAME_ID = 'play-game-frame';
const HAND_CARD = '.card[data-instance-id]';

const { server, browser } = await LaunchStudio();
try
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    await page.goto(`${server.origin}${STUDIO_PAGE}`);
    await page.waitForSelector(Settings.pages.readySelector);
    await Pause(800);

    // 1. Verify legacy Sandbox is absent from View -> Other windows.
    await page.locator(MENU_BUTTON, { hasText: /^View$/ }).first().click();
    await Pause(300);
    const viewItems = await page.locator(MENU_ITEM).allInnerTexts();
    assert.ok(viewItems.some((text) => text.includes('Playtest')), 'View lists Playtest');
    assert.equal(
        viewItems.some((text) => /^\s*Sandbox\s*$/i.test(text)),
        false,
        'View does not list separate legacy Sandbox pane',
    );
    await page.keyboard.press('Escape');
    await Pause(200);

    // 2. Verify legacy Sandbox is absent from '+' New Tab menu.
    await page.locator('.well-new-tab').first().click();
    await Pause(300);
    const newTabItems = await page.locator(MENU_ITEM).allInnerTexts();
    assert.ok(newTabItems.some((text) => text.includes('Playtest')), '+ menu lists Playtest');
    assert.equal(
        newTabItems.some((text) => /^\s*Sandbox\s*$/i.test(text)),
        false,
        '+ menu does not list separate legacy Sandbox pane',
    );
    await page.keyboard.press('Escape');
    await Pause(200);

    // 3. Click Tools -> Open combat simulator: must open Playtest (J) with Sandbox bar expanded.
    await page.locator(MENU_BUTTON, { hasText: /^Tools$/ }).first().click();
    await Pause(300);
    await page.locator(MENU_ITEM, { hasText: /combat simulator/i }).first().click();
    await Pause(1200);

    const activeWellTab = await page.locator('.well-tab.active').first().innerText();
    assert.ok(activeWellTab.includes('Playtest'), `Playtest tab active, got: ${activeWellTab}`);
    assert.equal(
        await page.locator('.sandbox-body').isVisible(),
        true,
        'Sandbox customization bar auto-expanded in Playtest',
    );
    assert.equal(
        await page.locator('.sandbox-scenario-row').isVisible(),
        true,
        'Sandbox scenario customization row is visible',
    );

    // 4. Test Slots menu (Save to A -> Load A -> active pill becomes Slot A).
    await page.locator('.sandbox-scenario-row button', { hasText: /Slots/ }).click();
    await Pause(200);
    await page.locator(MENU_ITEM, { hasText: 'Save to A' }).click();
    await Pause(300);
    await page.locator('.sandbox-scenario-row button', { hasText: /Slots/ }).click();
    await Pause(200);
    await page.locator(MENU_ITEM, { hasText: 'Load A' }).click();
    await Pause(300);
    const slotLabel = await page.locator('.sandbox-slot-pill').innerText();
    assert.ok(slotLabel.includes('Slot A'), `expected Slot A pill, got: ${slotLabel}`);

    // 5. Pick the second class + first enemy + Edited card first -> Start custom fight.
    const classSelect = page.locator('.sandbox-scenario-row select[aria-label="Class"]');
    const enemySelect = page.locator('.sandbox-scenario-row select[aria-label="Enemy"]');
    const pickedClass = await classSelect.locator('option').nth(1).getAttribute('value');
    const pickedEnemy = await enemySelect.locator('option').first().getAttribute('value');
    await classSelect.selectOption(pickedClass);
    await Pause(300);
    await enemySelect.selectOption(pickedEnemy);
    await Pause(300);
    const editedCheck = page.locator('.sandbox-check input[type="checkbox"]');
    if (!(await editedCheck.isChecked()))
    {
        await editedCheck.check();
    }
    await page.locator('.sandbox-apply-btn').click();

    await page.waitForFunction(
        (options) =>
            document.getElementById(options.frame)
                ?.contentDocument?.querySelector(options.card),
        { frame: FRAME_ID, card: HAND_CARD },
        { timeout: 30000 },
    );
    await Pause(1000);

    const frameSrc = await page.locator(`#${FRAME_ID}`).getAttribute('src');
    assert.ok(frameSrc.includes('fightSetup='), `expected fightSetup in frame src: ${frameSrc}`);
    const parsedSetup = JSON.parse(new URL(frameSrc, server.origin).searchParams.get('fightSetup'));
    assert.equal(parsedSetup.player.class, pickedClass);
    assert.equal(parsedSetup.enemies[0].enemy, pickedEnemy);
    assert.ok(
        Array.isArray(parsedSetup.player.startingHand) && parsedSetup.player.startingHand.length > 0,
        'edited card placed in startingHand',
    );

    const game = GameFrame(page);
    const handCount = await game.locator(HAND_CARD).count();
    assert.ok(handCount > 0, `in-game combat dealt ${handCount} cards in hand`);
    assert.equal(
        await page.locator('.sandbox-actions-row button', { hasText: 'Refill' }).isDisabled(),
        false,
        'live fight Refill button enabled once connected',
    );
    await page.locator('.sandbox-actions-row button', { hasText: 'Refill' }).click();
    await Pause(400);

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('; ')}`);

    if (process.env.SCREENSHOT_PATH)
    {
        await page.screenshot({ path: process.env.SCREENSHOT_PATH });
    }
    console.log(
        `PASS merged Playtest + Sandbox: class=${parsedSetup.player.class}, enemy=${parsedSetup.enemies[0].enemy}, hand=${handCount}, firstCard=${parsedSetup.player.startingHand[0]}`,
    );
}
finally
{
    await browser.close();
    server.stop();
}
