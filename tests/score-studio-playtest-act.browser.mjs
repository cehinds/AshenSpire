// Usage: node tests/score-studio-playtest-act.browser.mjs
// Real browser check of acting on the fight from Score Studio: the right-click menus on an enemy
// and a card, Set HP with its live-change mark and Revert all, the sandbox toolbar and a card
// dragged from the Solution Explorer onto the game's hand.
import assert from 'node:assert/strict';
import {
    EngineFight,
    GameFrame,
    LaunchStudio,
    LiveBarText,
    OpenMenuEntries,
    OpenPlaytest,
    Pause,
    RightClickInGame,
} from './helpers/studio-playtest-driver.mjs';

const ENEMY = '.combatant.enemy-target-hitbox';
const CARD = '.card[data-instance-id]';
const MENU_ITEM = '.menu .mi';
const NEW_HP = '4';
const HP_PATH = 'e1.hp';
const WATCH_HP_DROP = 6;
const WATCH_HP_RISE = 3;
const LIVE_STATE_MODULE = '/tools/score-studio/studio/playDebug/liveEditState.js';
const PASS_MESSAGE = 'PASS acting on the fight: menus, Set HP and Revert all, sandbox and drop.';
const EXPLORER_CARDS_FOLDER = {
    x: 30,
    y: 189,
};
const GRAB = {
    x: 20,
    y: 11,
};

async function pickMenu(page, text)
{
    await page.locator(MENU_ITEM, { hasText: text }).first().click();
    await Pause(500);
}

async function assertMenus(page)
{
    await RightClickInGame(page, ENEMY);
    const enemy = await OpenMenuEntries(page);
    ['Set HP…', 'Add status…', 'Force next card…', 'Kill'].forEach((label) =>
        assert.ok(enemy.includes(label), label)
    );
    assert.ok(enemy.includes('Swap deck… (grey)'), 'swap deck is grey');
    assert.ok(enemy.includes('Remove status… (grey)'), 'no status to remove yet');
    await page.keyboard.press('Escape');
    await RightClickInGame(page, CARD);
    const card = await OpenMenuEntries(page);
    ['Upgrade', 'Duplicate to hand', 'Discard', 'Exhaust', 'Move to top of draw']
        .forEach((label) => assert.ok(card.includes(label), label));
    await page.keyboard.press('Escape');
}

async function assertSetHpAndRevert(page)
{
    const before = await EngineFight(page);
    await RightClickInGame(page, ENEMY);
    await pickMenu(page, 'Set HP');
    await page.locator('.modal input').first().fill(NEW_HP);
    await page.locator('.modal button', { hasText: 'Set HP' }).click();
    await Pause();
    assert.equal((await EngineFight(page)).enemyHp, Number(NEW_HP));
    assert.match(await LiveBarText(page), /1 live change/);
    await page.locator('.live-bar button', { hasText: 'Revert all' }).click();
    await Pause();
    assert.equal((await EngineFight(page)).enemyHp, before.enemyHp, 'revert puts the HP back');
    assert.equal(await LiveBarText(page), null);
}

async function setHpFromMenu(page)
{
    await RightClickInGame(page, ENEMY);
    await pickMenu(page, 'Set HP');
    await page.locator('.modal input').first().fill(NEW_HP);
    await page.locator('.modal button', { hasText: 'Set HP' }).click();
    await Pause();
}

function watchSetsHp(page, value, before)
{
    return page.evaluate(async (call) =>
    {
        const state = await import(call.module);
        state.SetLiveValue(call.path, call.value, call.before);
    }, {
        module: LIVE_STATE_MODULE,
        path: HP_PATH,
        value,
        before,
    });
}

async function revertAll(page)
{
    await page.locator('.live-bar button', { hasText: 'Revert all' }).click();
    await Pause();
}

// Revert all takes the Watch edit and the action back in the order they were made, newest first.
async function assertRevertAllKeepsOrder(page)
{
    const original = (await EngineFight(page)).enemyHp;
    await watchSetsHp(page, original - WATCH_HP_DROP, original);
    await Pause();
    await setHpFromMenu(page);
    assert.equal((await EngineFight(page)).enemyHp, Number(NEW_HP));
    await revertAll(page);
    assert.equal((await EngineFight(page)).enemyHp, original, 'watch edit, then action');
    await setHpFromMenu(page);
    await watchSetsHp(page, Number(NEW_HP) + WATCH_HP_RISE, Number(NEW_HP));
    await Pause();
    assert.equal((await EngineFight(page)).enemyHp, Number(NEW_HP) + WATCH_HP_RISE);
    await revertAll(page);
    assert.equal((await EngineFight(page)).enemyHp, original, 'action, then watch edit');
}

async function assertSandboxAndDrop(page)
{
    await page.locator('.sandbox-head').click();
    await RightClickInGame(page, CARD);
    await pickMenu(page, 'Discard');
    const afterDiscard = await EngineFight(page);
    await page.locator('.sandbox-body button', { hasText: 'Draw' }).click();
    await Pause();
    assert.equal((await EngineFight(page)).hand, afterDiscard.hand + 1, 'Draw 1 refills the hand');
    await page.locator('.sandbox-body button', { hasText: 'Heal player' }).click();
    await Pause(500);
    await RightClickInGame(page, CARD);
    await pickMenu(page, 'Discard');
    const room = await EngineFight(page);
    await dragExplorerCardToHand(page);
    assert.equal((await EngineFight(page)).hand, room.hand + 1, 'the dropped card is in hand');
}

async function dragExplorerCardToHand(page)
{
    await page.mouse.click(EXPLORER_CARDS_FOLDER.x, EXPLORER_CARDS_FOLDER.y);
    await Pause();
    const box = await page.locator('[data-play-drag]').first().boundingBox();
    const frame = await page.locator('#play-game-frame').boundingBox();
    await page.mouse.move(box.x + GRAB.x, box.y + GRAB.y);
    await page.mouse.down();
    await page.mouse.move(box.x + GRAB.x * 3, box.y, { steps: 4 });
    await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height - 70, { steps: 8 });
    await Pause();
    assert.ok(await page.locator('.play-drop-zone:not([hidden])').count() > 0, 'drop areas show');
    await page.mouse.move(frame.x + frame.width / 2 + 4, frame.y + frame.height - 68, { steps: 3 });
    await page.mouse.up();
    await Pause();
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        assert.ok(GameFrame(page));
        await assertMenus(page);
        await assertSetHpAndRevert(page);
        await assertRevertAllKeepsOrder(page);
        await assertSandboxAndDrop(page);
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
