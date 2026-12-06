// Usage: node tests/score-studio-playtest-rewind-hand.browser.mjs
// Real browser check that stepping back in a Fight setup with a chosen starting hand restores the
// hand the player had: the opening poses of the setup are not dealt again over it, so the hand is
// the one before the command and no card instance appears twice.
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import {
    EngineFight,
    EngineSignature,
    LaunchStudio,
    OpenSetupPlaytest,
    RunDebugActionInStudio,
    WaitForCommands,
    WaitForReplayIdle,
} from './helpers/studio-playtest-driver.mjs';

const STEP_BACK = '[aria-label="Step back"]';
const HAND_SIZE = 4;
const PLAYER_CLASS = contentBundle.classes[0].id;
const HAND_CARDS = contentBundle.cards
    .filter((card) => card.class === PLAYER_CLASS)
    .slice(0, HAND_SIZE)
    .map((card) => card.id);
const SETUP = {
    id: 'rewind_hand_test',
    name: 'Rewind hand test',
    player: {
        class: PLAYER_CLASS,
        startingHand: HAND_CARDS,
    },
    enemies: [
        {
            enemy: contentBundle.enemies[0].id,
            count: 1,
        },
    ],
    seed: {
        mode: 'fixed',
        value: '42',
    },
};
const PASS_MESSAGE =
    'PASS Step back keeps the starting hand of a Fight setup with no repeated card.';

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenSetupPlaytest(browser, server, SETUP);
        const before = await EngineSignature(page);
        const piles = await EngineFight(page);
        const [first] = JSON.parse(before).hand;
        await RunDebugActionInStudio(page, 'discardCard', { cardInstanceId: first });
        await WaitForCommands(page, 1);
        await page.locator(STEP_BACK).click();
        await WaitForReplayIdle(page);
        const after = await EngineSignature(page);
        assert.equal(after, before, 'the hand is as it was before the command');
        assert.deepEqual(
            await EngineFight(page),
            piles,
            'the draw and discard piles are as they were',
        );
        const { hand } = JSON.parse(after);
        assert.equal(new Set(hand).size, hand.length, 'every card instance appears once');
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
