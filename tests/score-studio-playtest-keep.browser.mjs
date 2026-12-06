// Usage: node tests/score-studio-playtest-keep.browser.mjs
// Real browser check of three Keep and Step back edges: a live HP edit made before Keep survives a
// step back to a point after Keep; a Keep whose project save fails (or is stale) changes nothing
// and
// says why; and rewinding to zero commands by reload replays no command.
import assert from 'node:assert/strict';
import {
    EngineFight,
    EngineSignature,
    LaunchStudio,
    LiveBarText,
    OpenPlaytest,
    Pause,
    RecordedKinds,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const STEP_BACK = '[aria-label="Step back"]';
const ENEMY_ID = 'e1';
const ENEMY_HP_ROW = '[data-watch-path="e1.hp"] .dbg-value';
const EDIT_BOX = '.dbg-edit';
const LOW_HP = 3;
const LEAD_COMMANDS = 6;
const SAVE_FAILURES = ['failed', 'stale'];
const PASS_MESSAGE =
    'PASS Keep keeps Step back whole, refuses a failed save, and zero replays nothing.';

function runInStudio(page, source, argument)
{
    return page.evaluate(source, argument);
}

async function commandsRun(page, count)
{
    for (let index = 0; index < count; index += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, index + 1);
    }
}

async function enemyHp(page)
{
    return (await EngineFight(page)).enemyHp;
}

// A live edit in the Watch row, which is a patch in the journal and not a command.
async function editEnemyHp(page, value)
{
    await page.locator(ENEMY_HP_ROW).first().scrollIntoViewIfNeeded();
    await page.locator(ENEMY_HP_ROW).first().click();
    await page.locator(EDIT_BOX).fill(String(value));
    await page.keyboard.press('Enter');
    await Pause();
}

async function keep(page)
{
    return runInStudio(page, async () =>
    {
        const actions = await import('/tools/score-studio/studio/playDebug/liveEditActions.js');
        return actions.KeepLiveChanges();
    });
}

async function assertKeepKeepsStepBack(page)
{
    await commandsRun(page, LEAD_COMMANDS);
    await editEnemyHp(page, LOW_HP);
    assert.equal(await keep(page), true, 'Keep finished');
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, LEAD_COMMANDS + 1);
    await page.locator(STEP_BACK).click();
    await WaitForReplayIdle(page);
    assert.equal(await enemyHp(page), LOW_HP, 'the HP set before Keep is still there');
}

async function failingSave(page, result)
{
    await runInStudio(page, async (outcome) =>
    {
        const state = await import('/tools/score-studio/studio/studioState.js');
        const session = state.StudioUi.projectSession;
        window.keptSave = session.Save;
        session.Save = async () => ({ result: outcome });
    }, result);
}

async function restoreSave(page)
{
    await runInStudio(page, async () =>
    {
        const state = await import('/tools/score-studio/studio/studioState.js');
        state.StudioUi.projectSession.Save = window.keptSave;
    });
}

async function assertFailedSaveKeepsEdits(page)
{
    await editEnemyHp(page, LOW_HP + 1);
    const barBefore = await LiveBarText(page);
    for (const result of SAVE_FAILURES)
    {
        await failingSave(page, result);
        assert.equal(await keep(page), false, `a ${result} save refuses Keep`);
        assert.equal(await LiveBarText(page), barBefore, `a ${result} save leaves the bar`);
        await restoreSave(page);
    }
}

async function assertZeroReplaysNothing(page)
{
    await runInStudio(page, async () =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        const player = await import('/tools/score-studio/studio/playDebug/replayPlayer.js');
        window.zeroDone = false;
        player.PlayReplay(recorder.CurrentRecording(), 0, {
            allowZero: true,
            quiet: true,
            onDone: () =>
            {
                window.zeroDone = true;
            },
        });
    });
    await page.waitForFunction(() => window.zeroDone, null, { timeout: 60000 });
    await WaitForReplayIdle(page);
    assert.equal((await RecordedKinds(page)).length, 0, 'no command was replayed');
    assert.ok(JSON.parse(await EngineSignature(page)).hand.length > 0, 'the opening fight is up');
}

// A replay saved with the journal makes the same live edits when it is played again.
async function assertSavedReplayReproduces(page)
{
    await editEnemyHp(page, LOW_HP);
    const count = (await RecordedKinds(page)).length + 1;
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, count);
    const hpBefore = await enemyHp(page);
    await runInStudio(page, async () =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const recorder = await import(base + 'replayRecorder.js');
        const stream = await import(base + 'replayStream.js');
        const state = await import(base + 'liveEditState.js');
        const player = await import(base + 'replayPlayer.js');
        const record = stream.ReplayRecordOf(
            { name: 'saved' },
            recorder.CurrentRecording(),
            state.LiveJournal(),
        );
        window.savedDone = false;
        player.PlayReplay(record, record.commands.length, {
            quiet: true,
            onDone: () =>
            {
                window.savedDone = true;
            },
        });
    });
    await page.waitForFunction(() => window.savedDone, null, { timeout: 60000 });
    await WaitForReplayIdle(page);
    assert.equal(await enemyHp(page), hpBefore, 'the saved replay ends where the fight did');
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        await assertKeepKeepsStepBack(page);
        await assertFailedSaveKeepsEdits(page);
        await assertSavedReplayReproduces(page);
        await assertZeroReplaysNothing(page);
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
