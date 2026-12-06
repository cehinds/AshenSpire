// Usage: node tests/score-studio-playtest-boss.browser.mjs
// Real browser check of the boss tools: a boss's phases show in Watch, its threshold is edited live
// and reverted, the scrubber jumps back to the start of a phase that has fired, and Save as Fight
// setup puts the fight in the Fight setups list.
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import {
    EngineFight,
    GameFrame,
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
const DEF_PATH = 'phases.0.pct';
const ORIGINAL_THRESHOLD = 50;
const RAISED_THRESHOLD = 80;
const SHORT_COUNT = 2;
const THRESHOLD_POLLS = 20;
const THRESHOLD_POLL_MS = 500;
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

const REVERT_WAIT_MS = 15000;

async function assertThresholdEditReverts(page)
{
    await page.locator(`${ROW('pct')} .dbg-value`).click();
    await page.locator('.dbg-edit').fill(NEW_THRESHOLD);
    await page.keyboard.press('Enter');
    await Pause();
    assert.match(await phaseText(page, 'pct'), new RegExp(NEW_THRESHOLD));
    assert.match(await LiveBarText(page), /1 live change/);
    await page.locator('.live-bar button', { hasText: 'Revert all' }).click();
    await page.waitForFunction(
        () => document.querySelector('.live-bar')?.hidden !== false,
        null,
        { timeout: REVERT_WAIT_MS },
    );
    assert.equal(await LiveBarText(page), null, 'the bar clears once the restore is confirmed');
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

// A replay saved after a kept threshold edit, shortened to before the edit, still carries the
// field as the fight began it; playing it installs that value, and the edit open before the load
// applies again once the replay is adopted.
async function assertShortenedReplayCarriesDefBaseline(browser, server)
{
    const { page, errors } = await OpenSetupPlaytest(browser, server, SETUP);
    for (let count = 1; count <= SHORT_COUNT + 1; count += 1)
    {
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, count);
    }
    await page.evaluate(async (def) =>
    {
        const base = '/tools/score-studio/studio/playDebug/';
        const state = await import(base + 'liveEditState.js');
        const recorder = await import(base + 'replayRecorder.js');
        const stream = await import(base + 'replayStream.js');
        const player = await import(base + 'replayPlayer.js');
        const protocol =
            (await import('/src/dev/studioDebugProtocol.json', { with: { type: 'json' } })).default;
        state.SetDefValue('enemies', def.id, def.path, def.raised, def.original);
        // The journal of a replay shortened before the edit no longer names the field.
        const record = stream.ReplayRecordOf(
            { name: 'saved' },
            recorder.CurrentRecording(),
            [],
            state.SessionBaselines(),
        );
        const frame = document.getElementById('play-game-frame');
        window.sentReplay = null;
        frame.addEventListener('load', () =>
        {
            const gameWindow = frame.contentWindow;
            const relay = gameWindow.postMessage;
            gameWindow.postMessage = (message, ...rest) =>
            {
                if (message?.kind === protocol.watch.toGame.replay)
                {
                    window.sentReplay = message.payload;
                }
                return relay.call(gameWindow, message, ...rest);
            };
        });
        window.defReplayDone = false;
        player.PlayReplay(record, def.count, {
            onDone: () =>
            {
                window.defReplayDone = true;
            },
        });
    }, {
        id: BOSS_ID,
        path: DEF_PATH,
        raised: RAISED_THRESHOLD,
        original: ORIGINAL_THRESHOLD,
        count: SHORT_COUNT,
    });
    await page.waitForFunction(() => window.defReplayDone, null, { timeout: 90000 });
    await WaitForReplayIdle(page);
    await Pause(1500);
    const lead = await page.evaluate(() => window.sentReplay?.commands?.[0]?.patch ?? []);
    assert.deepEqual(
        lead.map((change) => [change.kind, change.registry, change.id, change.path, change.value]),
        [['def', 'enemies', BOSS_ID, DEF_PATH, ORIGINAL_THRESHOLD]],
        'playback installs the carried field though no journal entry names it',
    );
    // The edit open before the load is the player's: it applies once the replay is adopted.
    let held = null;
    for (let attempt = 0; attempt < THRESHOLD_POLLS && held !== RAISED_THRESHOLD; attempt += 1)
    {
        await Pause(THRESHOLD_POLL_MS);
        held = await GameFrame(page).evaluate(async ({ id, path }) =>
        {
            const observer = await import('/src/engine/dispatchObserver.js');
            const registry = observer.MountedCombat().registries.enemies;
            return path.split('.').reduce((node, part) => node?.[part], registry.get(id));
        }, { id: BOSS_ID, path: DEF_PATH });
    }
    assert.equal(held, RAISED_THRESHOLD, 'the open threshold edit applies after the replay');
    assert.deepEqual(errors, []);
    await page.close();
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
        await assertShortenedReplayCarriesDefBaseline(browser, server);
        console.log(PASS_MESSAGE);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
