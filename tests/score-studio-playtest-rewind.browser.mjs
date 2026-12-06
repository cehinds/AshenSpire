// Usage: node tests/score-studio-playtest-rewind.browser.mjs
// Real browser check of Step back: a card is played and two debug actions run, then the Step back
// button undoes them one by one. Each step leaves the fight as it was after that many commands
// (the engine's own hand and HP), Output shows one "debug: step back" row each, the button is off
// with a reason when there is nothing to undo, and replaying forward gives the original digests.
import assert from 'node:assert/strict';
import {
    DismissFlyout,
    EngineSignature,
    HandCards,
    HandTexts,
    LiveBarText,
    StudioCardEffects,
    GameFrame,
    LaunchStudio,
    OpenPlaytest,
    Pause,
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
const AMOUNT_BUTTON = '.effect-row[data-effect="0"] button';
const AMOUNT_BUTTON_INDEX = 1;
const PICKER_INPUT = '.value-picker input';
const NEW_AMOUNT = '30';
const DAMAGE_WORD = 'damage';
const NUMBER = /(\d+) damage/;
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

// A card edit made between two commands is kept by a step back to after it and dropped by one to
// before it.
async function assertLiveEditCoherence(browser, server)
{
    const { page, errors } = await OpenPlaytest(browser, server);
    const texts = await HandTexts(page);
    const index = texts.findIndex((text) => text.includes(DAMAGE_WORD));
    assert.ok(index >= 0, 'the hand has an attack card');
    const card = (await HandCards(page))[index];
    const original = await StudioCardEffects(page, card.id);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 1);
    await page.evaluate(async (id) =>
    {
        const gallery = await import(
            '/tools/score-studio/studio/workspace/gallery/galleryActions.js'
        );
        gallery.SelectEntry({
            kind: 'card',
            id,
        });
    }, card.id);
    await Pause();
    await page.locator('.edge-tab', { hasText: 'Properties' }).first().click();
    await Pause();
    await page.locator(AMOUNT_BUTTON).nth(AMOUNT_BUTTON_INDEX).click();
    await page.locator(PICKER_INPUT).fill(NEW_AMOUNT);
    await page.keyboard.press('Enter');
    await Pause();
    await DismissFlyout(page);
    assert.match(await LiveBarText(page), /1 live change/);
    await RunDebugActionInStudio(page, 'healPlayer', {});
    await WaitForCommands(page, 2);
    await stepBack(page);
    assert.notEqual(
        await StudioCardEffects(page, card.id),
        original,
        'an edit made before the point is kept',
    );
    assert.match(await LiveBarText(page), /1 live change/);
    const nowAt = (await HandCards(page)).findIndex((own) => own.id === card.id);
    const shown = Number(NUMBER.exec((await HandTexts(page))[nowAt])[1]);
    assert.ok(shown > Number(NUMBER.exec(texts[index])[1]), 'the game has the edit again');
    await stepBack(page);
    assert.equal(
        await StudioCardEffects(page, card.id),
        original,
        'an edit made after the point is dropped',
    );
    assert.equal(await LiveBarText(page), null);
    assert.deepEqual(errors, []);
}

// Restart from here saves the fight as a replay and rebuilds it to the same point.
async function assertRestartFromHere(page, signature)
{
    await page.locator('.sandbox-head').click();
    await page.locator('.sandbox-body button', { hasText: 'Restart from here' }).click();
    await WaitForReplayIdle(page);
    const saved = await page.evaluate(async () =>
    {
        const store = await import('/tools/score-studio/studio/playDebug/replayStore.js');
        const record = store.Replays().find((own) => own.name.startsWith('From here'));
        return record && {
            commands: record.commands.length,
            checks: record.checks.length,
        };
    });
    assert.deepEqual(saved, {
        commands: 3,
        checks: 3,
    });
    assert.equal(await EngineSignature(page), signature, 'the fight is as it stood');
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
        assert.equal(
            await page.evaluate(() => window.frameWatch.loads),
            0,
            'a checkpoint was mounted in the page, no reload',
        );
        assert.deepEqual(await RecordedKinds(page), ['playCard', 'debugAction:setHp']);
        assert.notEqual(await EngineSignature(page), afterAll, 'the discard is undone');
        await stepBack(page);
        assert.deepEqual(await RecordedKinds(page), ['playCard']);
        assert.equal(
            await EngineSignature(page),
            afterPlay,
            'the fight is as it was after the play',
        );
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
        assert.deepEqual(
            await recordedDigests(page),
            original,
            'forward replay gives the same digests',
        );
        assert.equal(await EngineSignature(page), afterAll);
        await assertRestartFromHere(page, afterAll);
        assert.ok(GameFrame(page));
        assert.deepEqual(errors, []);
        await assertLiveEditCoherence(browser, server);
        console.log(PASS_MESSAGE);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
