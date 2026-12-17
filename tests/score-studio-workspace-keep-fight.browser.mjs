// Usage: node tests/score-studio-workspace-keep-fight.browser.mjs
// Real browser check that a running fight in the Playtest pane survives every pane move: Open in
// Code, a tab switch, floating, docking elsewhere and a full redraw leave the same frame with no
// new load, and the fight (turn, hand, energy, health) is as it was.
import assert from 'node:assert/strict';
import {
    FightSignature,
    InspectMenuPick,
    LaunchStudio,
    OpenPlaytest,
    Pause,
    PlayCard,
    PlaytestPanes,
    ShowWellTab,
} from './helpers/studio-playtest-driver.mjs';

const MODULE_BASE = '/tools/score-studio/studio/workspace/';
const REVEAL = 'hosted/revealPane.js';
const ACTIONS = 'panels/panelsActions.js';
const RENDER = 'panels/panelsRender.js';
const DOCK_DROP = 'zone';
const PASS_MESSAGE = 'PASS the running fight survives Open in Code, tab switches, float and dock.';

const Moves = Object.freeze([
    {
        name: 'Open in Code from the inspect menu',
        menu: 'Open in Code',
    },
    {
        name: 'switch to the Gallery tab',
        tab: 'Gallery',
    },
    {
        name: 'switch back to the Playtest tab',
        tab: 'Playtest',
    },
    {
        name: 'float Playtest',
        module: ACTIONS,
        call: 'FloatPane',
        args: [PlaytestPanes.playtest],
    },
    {
        name: 'dock Playtest in the bottom dock',
        module: ACTIONS,
        call: 'MovePane',
        args: [
            PlaytestPanes.playtest,
            {
                type: DOCK_DROP,
                zone: 'bottom',
            },
        ],
    },
    {
        name: 'dock Playtest in the left dock',
        module: ACTIONS,
        call: 'MovePane',
        args: [
            PlaytestPanes.playtest,
            {
                type: DOCK_DROP,
                zone: 'left',
            },
        ],
    },
    {
        name: 'redraw everything',
        module: RENDER,
        call: 'RedrawPanels',
        args: [],
    },
]);

async function runMove(page, move)
{
    if (move.menu)
    {
        await InspectMenuPick(page, move.menu);
        return;
    }
    if (move.tab)
    {
        await ShowWellTab(page, move.tab);
        return;
    }
    await page.evaluate(async (settings) =>
    {
        const loaded = await import(`${settings.base}${settings.move.module}`);
        loaded[settings.move.call](...settings.move.args);
    }, {
        base: MODULE_BASE,
        move,
    });
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        await PlayCard(page);
        const before = await FightSignature(page);
        assert.equal(before.loads, 0);
        for (const move of Moves)
        {
            await runMove(page, move);
            await Pause();
            assert.deepEqual(await FightSignature(page), before, move.name);
        }
        assert.deepEqual(errors, []);
        console.log(PASS_MESSAGE, before);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
