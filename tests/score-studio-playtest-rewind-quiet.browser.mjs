// Usage: node tests/score-studio-playtest-rewind-quiet.browser.mjs
// Real browser check that stepping back across a breakpoint's event is quiet: the rule's hit
// count stays as it was and Output gets no row but the step back's own.
import assert from 'node:assert/strict';
import {
    HandCards,
    LaunchStudio,
    OpenPlaytest,
    Pause,
    PlayCard,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const STEP_BACK = '[aria-label="Step back"]';
const ROW = '#output-list .line-row';
const STEP_BACK_ROW = 'step back';
const PLAYED_INDEX = 2;
const PASS_MESSAGE =
    'PASS stepping back across a breakpoint hit counts nothing and writes nothing.';

function breakpointHits(page)
{
    return page.evaluate(async () =>
    {
        const store = await import('/tools/score-studio/studio/playDebug/breakpointStore.js');
        return store.BreakpointRules().map((rule) => rule.hits);
    });
}

async function outputRows(page)
{
    const rows = await page.locator(ROW).allInnerTexts();
    return rows.filter((text) => !text.toLowerCase().includes(STEP_BACK_ROW)).length;
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        const played = (await HandCards(page))[PLAYED_INDEX];
        await page.evaluate(async (cardId) =>
        {
            const store = await import('/tools/score-studio/studio/playDebug/breakpointStore.js');
            store.AddBreakpoint('cardPlayed', { value: cardId });
        }, played.id);
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, 1);
        await PlayCard(page);
        await WaitForCommands(page, 2);
        assert.deepEqual(await breakpointHits(page), [1], 'the play hit the breakpoint once');
        await page.evaluate(async () =>
        {
            const channel = await import(
                '/tools/score-studio/studio/playDebug/playDebugChannel.js'
            );
            channel.RunPlayDebug();
        });
        await Pause();
        await RunDebugActionInStudio(page, 'healPlayer', {});
        await WaitForCommands(page, 3);
        const rowsBefore = await outputRows(page);
        await page.locator(STEP_BACK).click();
        await WaitForReplayIdle(page);
        assert.deepEqual(await breakpointHits(page), [1], 'the hit count did not move');
        assert.equal(await outputRows(page), rowsBefore, 'Output got no row from the rebuild');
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
