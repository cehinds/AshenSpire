// Drives Score Studio's Playtest pane in a real browser: the Playtesting layout, a fight, a card
// played, the frame's load count and a signature of the fight to compare before and after.
import { createRequire } from 'node:module';
import {
    BrowserSetup,
    Settings,
    StartServer,
} from '../../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';
const FIGHT_MARK = 'shot=combat';
const WINDOW_MENU = 'Window';
const LAYOUT_ITEM = 'Playtesting';
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';
const FRAME_ID = 'play-game-frame';
const HAND_CARD = '.card[data-instance-id]';
const ENEMY_BODY = '.combatant.enemy-target-hitbox';
const WELL_TAB = '.well-strip .well-tab';
const INSPECT_BUTTON = '[aria-label="Inspect"]';
const SETTLE_MS = 1200;
const FIGHT_TIMEOUT_MS = 30000;
const CARD_TO_PLAY = 2;
const VIEWPORT = {
    width: 1280,
    height: 800,
};

export const PlaytestPanes = Object.freeze({
    playtest: 'J',
    code: 'K',
    explorer: 'U',
});

export const Pause = (ms = SETTLE_MS) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts the server and Chrome; resolves { server, browser } to close when done. */
export async function LaunchStudio()
{
    const { chrome, env } = BrowserSetup();
    const require = createRequire(import.meta.url);
    const { chromium } = require(`${env.NODE_PATH}/${Settings.browser.playwrightPackage}`);
    const server = await StartServer();
    const browser = await chromium.launch({ executablePath: chrome });
    return {
        server,
        browser,
    };
}

async function pickWindowLayout(page)
{
    await page.locator(MENU_BUTTON, { hasText: new RegExp(`^${WINDOW_MENU}$`) }).first().click();
    await Pause(SETTLE_MS / 4);
    await page.locator(MENU_ITEM, { hasText: LAYOUT_ITEM }).first().click();
    await Pause();
}

/** Opens Studio in the Playtesting layout with a fight running and the frame's loads counted. */
export async function OpenPlaytest(browser, server)
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(`${server.origin}${STUDIO_PAGE}`);
    await page.waitForSelector(Settings.pages.readySelector);
    await pickWindowLayout(page);
    await page.evaluate(async () =>
    {
        const view = await import('/tools/score-studio/studio/playView.js');
        await view.StartPlayFight();
    });
    await page.waitForFunction(
        (options) => document.getElementById(options.frame)
            ?.contentDocument?.querySelector(options.card),
        {
            frame: FRAME_ID,
            card: HAND_CARD,
        },
        { timeout: FIGHT_TIMEOUT_MS },
    );
    await Pause();
    await page.evaluate((frameId) =>
    {
        const frame = document.getElementById(frameId);
        window.frameWatch = {
            frame,
            loads: 0,
        };
        frame.addEventListener('load', () =>
        {
            window.frameWatch.loads += 1;
        });
    }, FRAME_ID);
    return {
        page,
        errors,
    };
}

/** The running game's frame. */
export function GameFrame(page)
{
    return page.frames().find((frame) => frame.url().includes(FIGHT_MARK));
}

/** Plays one card from the hand on the first enemy. */
export async function PlayCard(page)
{
    const frame = GameFrame(page);
    await frame.locator(HAND_CARD).nth(CARD_TO_PLAY).click();
    await Pause(SETTLE_MS / 2);
    await frame.locator(ENEMY_BODY).first().click({ force: true });
    await Pause();
}

/** Shows a tab of the document well (Gallery, Playtest, Code) by pressing it. */
export async function ShowWellTab(page, name)
{
    await page.locator(WELL_TAB, { hasText: name }).first().click();
    await Pause();
}

/** Inspect is on; a right-click on the first hand card opens Studio's menu; the entry is run. */
export async function InspectMenuPick(page, entryText)
{
    await page.locator(INSPECT_BUTTON).first().click();
    await GameFrame(page).locator(HAND_CARD).first().click({
        button: 'right',
        force: true,
    });
    await Pause(SETTLE_MS / 2);
    await page.locator('.menu .mi', { hasText: entryText }).first().click();
    await Pause();
}

/** What shows of the fight: hand, energy, health and the Watch panel's turn. */
export function FightSignature(page)
{
    return page.evaluate((options) =>
    {
        const frame = document.getElementById(options.frame);
        const game = frame.contentDocument;
        const text = game.body.innerText.replace(/\s+/g, ' ');
        const studioText = document.body.innerText.replace(/\s+/g, ' ');
        return {
            sameFrame: window.frameWatch.frame === frame,
            loads: window.frameWatch.loads,
            hand: [...game.querySelectorAll(options.card)]
                .map((card) => card.dataset.instanceId)
                .join(','),
            health: (text.match(/HP (\d+\/\d+)/) || [])[1] ?? null,
            turn: (studioText.match(/Turn (\d+)/) || [])[1] ?? null,
            energy: (game.body.innerText.match(/(\d+)\n(\d+)\n(\d+) Draw/) || []).slice(1).join('/'),
        };
    }, {
        frame: FRAME_ID,
        card: HAND_CARD,
    });
}
