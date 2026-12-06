// Usage: node tests/score-studio-playtest-rewind.browser.mjs
// Real browser check of Step back: a card is played and two debug actions run, then the Step back
// button undoes them one by one. Each step leaves the fight as it was after that many commands
// (the engine's own hand and HP), Output shows one "debug: step back" row each, the button is off
// with a reason when there is nothing to undo, and replaying forward gives the original digests.
import assert from 'node:assert/strict';
import {
    EngineSignature,
    GameFrame,
    LaunchStudio,
    OpenPlaytest,
    PlayCard,
    RecordedKinds,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const STEP_BACK = '[aria-label="Step back"]';
const SECOND_ENEMY = 'e2';
const LOW_HP = 5;
const ROW = '#output-list .line-row';
const PASS_MESSAGE = 'PASS Step back undoes a play and debug actions, and forward replay matches.';

async function recordedDigests(page)
{
    return page.evaluate(async () =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        return recorder.CurrentRecording().checks;
    });
}

async function runDebugActions(page)
{
    await RunDebugActionInStudio(page, 'setHp', {
        targetId: SECOND_ENEMY,
        value: LOW_HP,
    });
    await WaitForCommands(page, 2);
    const hand = JSON.parse(await EngineSignature(page)).hand;
    await RunDebugActionInStudio(page, 'discardCard', { cardInstanceId: hand[0] });
    await WaitForCommands(page, 3);
}

async function stepBack(page)
{
    await page.locator(STEP_BACK).click();
    await WaitForReplayIdle(page);
}

// Identical rows fold into one with a count, so two steps back are one row marked (x2).
async function stepBackRow(page)
{
    const rows = (await page.locator(ROW).allInnerTexts())
        .filter((text) => text.includes('debug: step back'));
    return rows.map((text) => text.replace(/s+/g, ' '));
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        await PlayCard(page);
        await WaitForCommands(page, 1);
        const afterPlay = await EngineSignature(page);
        await runDebugActions(page);
        const afterAll = await EngineSignature(page);
        const original = await recordedDigests(page);
        assert.deepEqual(await RecordedKinds(page), [
            'playCard',
            'debugAction:setHp',
            'debugAction:discardCard',
        ]);
        await stepBack(page);
        assert.deepEqual(await RecordedKinds(page), ['playCard', 'debugAction:setHp']);
        assert.notEqual(await EngineSignature(page), afterAll, 'the discard is undone');
        await stepBack(page);
        assert.deepEqual(await RecordedKinds(page), ['playCard']);
        assert.equal(await EngineSignature(page), afterPlay, 'the fight is as it was after the play');
        const rows = await stepBackRow(page);
        assert.equal(rows.length, 1, 'the steps back are one row');
        assert.match(rows[0], /x2/, 'counted twice');
        await stepBack(page);
        assert.deepEqual(await RecordedKinds(page), []);
        assert.ok(await page.locator(STEP_BACK).isDisabled(), 'nothing left to undo');
        assert.ok((await page.locator(STEP_BACK).getAttribute('title')).includes('No command'));
        await page.evaluate(async () =>
        {
            const rewind = await import('/tools/score-studio/studio/playDebug/playRewind.js');
            rewind.ReplayForward();
        });
        await WaitForReplayIdle(page);
        assert.deepEqual(await recordedDigests(page), original, 'forward replay gives the same digests');
        assert.equal(await EngineSignature(page), afterAll);
        assert.ok(GameFrame(page));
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
