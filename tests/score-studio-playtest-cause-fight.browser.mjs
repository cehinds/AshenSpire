// Usage: node tests/score-studio-playtest-cause-fight.browser.mjs
// Real browser check that a cause reference belongs to its combat: a row written in fight A, opened
// after fight B has started (whose own cause ids count from 1 again), is refused and the Causes
// tree stays empty, never answered from fight B.
import assert from 'node:assert/strict';
import {
    LaunchStudio,
    OpenPlaytest,
    Pause,
    RunDebugActionInStudio,
    WaitForCommands,
} from './helpers/studio-playtest-driver.mjs';

const FRAME_SELECTOR = '.card[data-instance-id]';
const PASS_MESSAGE = 'PASS a cause row from an earlier fight is refused in the next fight.';

async function causeOfOutput(page, last)
{
    return page.evaluate(async (wantLast) =>
    {
        const log = await import('/tools/score-studio/studio/workspace/hosted/outputLog.js');
        const lines = log.OutputLog.Lines();
        const causes = lines.map((line) => line.cause).filter((cause) => cause?.id && cause.combat);
        return (wantLast ? causes.at(-1) : causes[0]) ?? null;
    }, last);
}

async function startNewFight(page)
{
    await page.evaluate(async () =>
    {
        const view = await import('/tools/score-studio/studio/playView.js');
        await view.StartPlayFight({ skipGuard: true });
    });
    await page.waitForFunction(
        (selector) => document.getElementById('play-game-frame')
            ?.contentDocument?.querySelector(selector),
        FRAME_SELECTOR,
        { timeout: 60000 },
    );
    await Pause(1500);
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, 1);
        const earlier = await causeOfOutput(page, false);
        assert.ok(earlier, 'fight A wrote a row that carries a cause and its combat');
        await startNewFight(page);
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, 1);
        const later = await causeOfOutput(page, true);
        assert.notEqual(later?.combat, earlier.combat, 'fight B is a different combat');
        const shown = await page.evaluate(async (cause) =>
        {
            const causes = await import('/tools/score-studio/studio/playDebug/playDebugCauses.js');
            causes.ShowCauseChain(cause.id, cause.combat);
            await new Promise((resolve) => setTimeout(resolve, 1500));
            return causes.CausesModel().nodes.size;
        }, earlier);
        assert.equal(shown, 0, 'the earlier fight is refused, not answered from this one');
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
