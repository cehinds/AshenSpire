// Usage: node tests/score-studio-playtest-live-edits.browser.mjs
// Real browser check of live edits in Score Studio: a card's damage changed in the Inspector
// shows in the running fight with an orange mark and the Playtest bar; a fighter's HP set in
// Watch applies at once; Revert all puts the record back; the reload guard asks Keep, Revert or
// Cancel. Keep is not run here because it writes the repository's card files.
import assert from 'node:assert/strict';
import {
    GameFrame,
    HandCards,
    HandTexts,
    LaunchStudio,
    LiveBarText,
    OpenPlaytest,
    Pause,
    PressHandCard,
    SelectedStudioCard,
    StudioCardEffects,
} from './helpers/studio-playtest-driver.mjs';

const NEW_AMOUNT = '40';
const ENEMY_HP_ROW = '[data-watch-path="e1.hp"] .dbg-value';
const EDIT_BOX = '.dbg-edit';
const EFFECT_AMOUNT_BUTTON = '.effect-row[data-effect="0"] button';
const AMOUNT_BUTTON_INDEX = 1;
const PICKER_INPUT = '.value-picker input';
const MARKED = '.live-override';
const BAR_ONE = '1 live change';
const BAR_TWO = '2 live changes';
const PASS_MESSAGE = 'PASS live edits apply, show their marks, revert and guard a reload.';
const DAMAGE_WORD = 'damage';
const NUMBER = /(\d+) damage/;

function amountOf(text)
{
    return Number(NUMBER.exec(text)?.[1]);
}

async function pressAttackCard(page)
{
    const hand = await HandCards(page);
    const at = (await HandTexts(page)).findIndex((text) => text.includes(DAMAGE_WORD));
    assert.ok(at >= 0, 'the hand has an attack card');
    await PressHandCard(page, at);
    return {
        index: at,
        id: hand[at].id,
    };
}

async function setDamageInInspector(page)
{
    await page.locator(EFFECT_AMOUNT_BUTTON).nth(AMOUNT_BUTTON_INDEX).click();
    await Pause(400);
    await page.locator(PICKER_INPUT).fill(NEW_AMOUNT);
    await page.keyboard.press('Enter');
    await Pause();
}

async function setEnemyHp(page, value)
{
    await page.locator(ENEMY_HP_ROW).first().scrollIntoViewIfNeeded();
    await page.locator(ENEMY_HP_ROW).first().click();
    await page.locator(EDIT_BOX).fill(String(value));
    await page.keyboard.press('Enter');
    await Pause();
}

async function assertEditShows(page, card, before)
{
    await setDamageInInspector(page);
    assert.equal(await LiveBarText(page), `${BAR_ONE} Keep Revert all`);
    assert.ok(await page.locator(MARKED).count() > 0, 'the changed field is marked');
    const after = amountOf((await HandTexts(page))[card.index]);
    assert.ok(after > amountOf(before[card.index]), 'the hand shows the new damage');
}

async function assertHpAppliesNow(page)
{
    await page.keyboard.press('Escape');
    await page.mouse.click(600, 300);
    await Pause(400);
    await setEnemyHp(page, 4);
    assert.match(await page.locator(ENEMY_HP_ROW).first().innerText(), /^4/);
    assert.match(await LiveBarText(page), new RegExp(BAR_TWO));
}

async function assertRevert(page, effectsBefore)
{
    await page.locator('.live-bar button', { hasText: 'Revert all' }).click();
    await Pause();
    assert.equal(await LiveBarText(page), null, 'the bar goes');
    assert.equal(await page.locator(MARKED).count(), 0, 'the marks go');
    assert.equal(await StudioCardEffects(page, await SelectedStudioCard(page)), effectsBefore);
}

async function assertReloadGuard(page, card, loadsBefore)
{
    await PressHandCard(page, card.index);
    await setDamageInInspector(page);
    await page.mouse.click(600, 300);
    await Pause(400);
    await page.locator('button', { hasText: /Reload$/ }).first().click();
    await Pause(500);
    const dialog = page.locator('.modal');
    assert.ok(await dialog.count() > 0, 'the guard asks');
    await dialog.locator('button', { hasText: 'Cancel' }).click();
    await Pause(500);
    assert.equal(await LiveBarText(page), `${BAR_ONE} Keep Revert all`, 'cancel keeps the changes');
    assert.equal(await page.evaluate(() => window.frameWatch.loads), loadsBefore, 'no reload');
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        const before = await HandTexts(page);
        const card = await pressAttackCard(page);
        const effectsBefore = await StudioCardEffects(page, card.id);
        await assertEditShows(page, card, before);
        await assertHpAppliesNow(page);
        await assertRevert(page, effectsBefore);
        await assertReloadGuard(page, card, 0);
        assert.ok(GameFrame(page), 'the fight is still there');
        assert.deepEqual(errors, []);
        console.log(PASS_MESSAGE);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
