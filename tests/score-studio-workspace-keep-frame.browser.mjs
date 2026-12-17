// Usage: node tests/score-studio-workspace-keep-frame.browser.mjs
// Real browser check that redraws never reload the game frame docked in Playtest (pane J): picking
// cards, editing an Inspector field, an Inspector redraw and a full redraw leave the same
// connected frame with no new load. A control that detaches the frame must count a load, so the
// check proves it can see one.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
    BrowserSetup,
    Settings,
    StartServer,
} from '../tools/workspace-dev/shared.mjs';

const WORKSPACE_BASE = '/tools/score-studio/studio/workspace/';
const PLAY_PANE = 'J';
const FRAME_SELECTOR = '#play-game-host iframe';
const TILE_SELECTOR = '#frame .tile[data-tile-kind]';
const FIELD_SELECTOR = '#frame #props input:not([type="checkbox"]):not([type="range"])';
const TILES_TO_PICK = 3;
const SETTLE_MS = 800;
const FRAME_SETTLE_MS = 3000;
const VIEWPORT = {
    width: 1280,
    height: 800,
};
const PASS_MESSAGE = 'PASS the Playtest frame survives card picks, field edits and redraws.';

async function startProbe(options)
{
    const { RevealPane } = await import(`${options.base}hosted/revealPane.js`);
    RevealPane(options.pane);
    await new Promise((resolve) => setTimeout(resolve, options.settle));
    const frame = document.querySelector(options.frame);
    window.keptFrame = {
        frame,
        host: frame?.parentNode,
        loads: 0,
    };
    frame?.addEventListener('load', () =>
    {
        window.keptFrame.loads += 1;
    });
    return Boolean(frame);
}

function readState(options)
{
    const kept = window.keptFrame;
    const frame = document.querySelector(options.frame);
    return {
        loads: kept.loads,
        sameFrame: frame === kept.frame,
        connected: kept.frame.isConnected,
        sameHost: kept.frame.parentNode === kept.host,
    };
}

async function pickCardsAndEdit(options)
{
    const pause = () => new Promise((resolve) => setTimeout(resolve, options.settle));
    const tiles = [...document.querySelectorAll(options.tile)].slice(0, options.count);
    for (const tile of tiles)
    {
        tile.click();
        await pause();
    }
    const field = document.querySelector(options.field);
    if (field)
    {
        field.value = `${field.value}x`;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        await pause();
    }
    return {
        picked: tiles.length,
        edited: Boolean(field),
    };
}

async function redrawEverything(options)
{
    const { RedrawInspector } = await import(`${options.base}inspector/inspectorRedraw.js`);
    const { RedrawPanels } = await import(`${options.base}panels/panelsRender.js`);
    const pause = () => new Promise((resolve) => setTimeout(resolve, options.settle));
    RedrawInspector();
    await pause();
    RedrawPanels();
    await pause();
}

async function detachControl(options)
{
    const kept = window.keptFrame;
    const before = kept.loads;
    kept.frame.remove();
    kept.host.append(kept.frame);
    await new Promise((resolve) => setTimeout(resolve, options.settle));
    return kept.loads - before;
}

async function openWorkspace(browser, server)
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.goto(`${server.origin}${Settings.pages.studio}`);
    await page.waitForSelector(Settings.pages.readySelector);
    return page;
}

async function run()
{
    const { chrome, env } = BrowserSetup();
    const require = createRequire(import.meta.url);
    const { chromium } = require(`${env.NODE_PATH}/${Settings.browser.playwrightPackage}`);
    const server = await StartServer();
    const browser = await chromium.launch({ executablePath: chrome });
    try
    {
        const page = await openWorkspace(browser, server);
        const errors = [];
        page.on('pageerror', (error) => errors.push(String(error)));
        const options = {
            base: WORKSPACE_BASE,
            pane: PLAY_PANE,
            frame: FRAME_SELECTOR,
            tile: TILE_SELECTOR,
            field: FIELD_SELECTOR,
            count: TILES_TO_PICK,
            settle: SETTLE_MS,
        };
        const hasFrame = await page.evaluate(startProbe, {
            ...options,
            settle: FRAME_SETTLE_MS,
        });
        assert.ok(hasFrame, 'Playtest shows the game frame');
        const edits = await page.evaluate(pickCardsAndEdit, options);
        assert.ok(edits.picked, 'the gallery has cards to pick');
        await page.evaluate(redrawEverything, {
            ...options,
            settle: FRAME_SETTLE_MS,
        });
        assert.deepEqual(await page.evaluate(readState, options), {
            loads: 0,
            sameFrame: true,
            connected: true,
            sameHost: true,
        });
        const controlLoads = await page.evaluate(detachControl, {
            ...options,
            settle: FRAME_SETTLE_MS,
        });
        assert.ok(controlLoads > 0, 'a detached frame reloads, so the check can see a load');
        assert.deepEqual(errors, []);
        console.log(PASS_MESSAGE, edits);
    }
    finally
    {
        await browser.close();
        server.stop();
    }
}

await run();
