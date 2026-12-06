// Usage: node tests/score-studio-playtest-boss.browser.mjs
// Real browser check of the boss tools: a boss's phases show in Watch, its threshold is edited live
// and reverted, the scrubber jumps back to the start of a phase that has fired, and Save as Fight
// setup puts the fight in the Fight setups list.
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import {
    EngineFight,
    LaunchStudio,
    LiveBarText,
    OpenSetupPlaytest,
    Pause,
    RecordedKinds,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const BOSS_ID = contentBundle.enemies.find((enemy) => enemy.phases?.length > 0).id;
const SETUP = {
    id: 'boss_test',
    name: 'Boss test',
    player: { class: contentBundle.classes[0].id },
    enemies: [
        {
            enemy: BOSS_ID,
            count: 1,
        },
    ],
    seed: {
        mode: 'fixed',
        value: '42',
    },
};
const ROW = (suffix) => `[data-watch-path$="phases.0.${suffix}"]`;
const LOW_HP = 3;
const NEW_THRESHOLD = '90';
const FIRST_THRESHOLD = 60;
const SECOND_THRESHOLD = 30;
const PASS_MESSAGE = 'PASS boss phases show, edit live, jump back and save as a Fight setup.';

async function phaseText(page, suffix)
{
    return (await page.locator(ROW(suffix)).first().innerText()).replace(/\s+/g, ' ');
}

async function assertPhaseFiresAndJumps(page)
{
    assert.match(await phaseText(page, 'scrub'), /not yet/);
    assert.ok(
        await page.locator(`${ROW('scrub')} button`).isDisabled(),
        'no jump before it starts',
    );
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    await RunDebugActionInStudio(page, 'setHp', {
        targetId: 'e1',
        value: LOW_HP,
    });
    await WaitForCommands(page, 2);
    await Pause();
    assert.match(await phaseText(page, 'scrub'), /fired at command 2/);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 3);
    await Pause();
    const jump = page.locator(`${ROW('scrub')} button`);
    assert.equal(await jump.isDisabled(), false, 'a fired phase can be jumped back to');
    await jump.click();
    await WaitForReplayIdle(page);
    assert.deepEqual(
        (await RecordedKinds(page)).length,
        2,
        'the fight is at the start of the phase',
    );
    assert.equal(await page.evaluate(() => window.frameWatch.loads), 0, 'no reload');
    assert.ok((await EngineFight(page)).enemyHp <= LOW_HP);
}

async function assertThresholdEditReverts(page)
{
    await page.locator(`${ROW('pct')} .dbg-value`).click();
    await page.locator('.dbg-edit').fill(NEW_THRESHOLD);
    await page.keyboard.press('Enter');
    await Pause();
    assert.match(await phaseText(page, 'pct'), new RegExp(NEW_THRESHOLD));
    assert.match(await LiveBarText(page), /1 live change/);
    await page.locator('.live-bar button', { hasText: 'Revert all' }).click();
    await Pause();
    assert.equal(await LiveBarText(page), null);
    assert.doesNotMatch(await phaseText(page, 'pct'), new RegExp(NEW_THRESHOLD));
}

// A threshold edited after command 1 and again after command 2: stepping back to command 1 leaves
// the first value as the unkept one, the one Keep would write.
async function assertStepBackRestoresDefValue(page)
{
    const editAfter = async (commands, value) =>
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, commands);
        await page.evaluate(async (threshold) =>
        {
            const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
            state.SetDefValue('enemies', window.bossDefId, 'phases.0.pct', threshold, 50);
        }, value);
    };
    await page.evaluate((id) =>
    {
        window.bossDefId = id;
    }, BOSS_ID);
    const before = (await RecordedKinds(page)).length;
    await editAfter(before + 1, FIRST_THRESHOLD);
    await editAfter(before + 2, SECOND_THRESHOLD);
    await page.locator('[aria-label="Step back"]').click();
    await WaitForReplayIdle(page);
    const values = await page.evaluate(async () =>
    {
        const state = await import('/tools/score-studio/studio/playDebug/liveEditState.js');
        return state.DefValues().map((entry) => entry.value);
    });
    assert.deepEqual(values, [FIRST_THRESHOLD], 'the value at that point is the one to keep');
}

async function assertSavedAsSetup(page)
{
    await page.locator('.sandbox-head').click();
    await page.locator('.sandbox-body button', { hasText: 'Save as Fight setup' }).click();
    await Pause(3000);
    const saved = await page.evaluate(async (bossId) =>
    {
        const store = await import('/tools/score-studio/studio/fightSetupStore.js');
        const setups = await store.RefreshKnownSetups();
        const found = setups.find((setup) => setup.id.startsWith('fight_'));
        return found && found.enemies.map((line) => line.enemy).includes(bossId);
    }, BOSS_ID);
    assert.equal(saved, true, 'the fight is in the Fight setups list');
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenSetupPlaytest(browser, server, SETUP);
        await assertThresholdEditReverts(page);
        await assertPhaseFiresAndJumps(page);
        await assertStepBackRestoresDefValue(page);
        await assertSavedAsSetup(page);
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
