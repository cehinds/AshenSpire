// Drives Score Studio's Playtest pane in a real browser: the Playtesting layout, a fight, a card
// played, the frame's load count and a signature of the fight to compare before and after.
import { createRequire } from 'node:module';
import { BrowserSetup, Settings, StartServer } from '../../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';
const FIGHT_MARK = 'shot=combat';
const SETUP_MARK = 'fightSetup=';
const WINDOW_MENU = 'Window';
const LAYOUT_ITEM = 'Playtesting';
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';
const FRAME_ID = 'play-game-frame';
const HAND_CARD = '.card[data-instance-id]';
const ENEMY_BODY = '.combatant.enemy-target-hitbox';
const LINE_BREAK = '\n';
const GALLERY_TAB = 'Gallery';
const GALLERY_SEARCH = /Search gallery/;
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

/**
 * Opens Studio in the Playtesting layout with a Fight setup played (a boss fight, say) and its
 * frame's loads counted.
 */
export async function OpenSetupPlaytest(browser, server, setup)
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(`${server.origin}${STUDIO_PAGE}`);
    await page.waitForSelector(Settings.pages.readySelector);
    await pickWindowLayout(page);
    await page.evaluate(async (record) =>
    {
        const actions = await import('/tools/score-studio/studio/fightSetupActions.js');
        actions.PlayFightSetup(record);
    }, setup);
    await page.waitForFunction(
        (options) =>
            document.getElementById(options.frame)
                ?.contentDocument?.querySelector(options.card),
        {
            frame: FRAME_ID,
            card: HAND_CARD,
        },
        { timeout: FIGHT_TIMEOUT_MS },
    );
    await Pause(SETTLE_MS * 2);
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
        (options) =>
            document.getElementById(options.frame)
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
    return page.frames().find((frame) =>
        frame.url().includes(FIGHT_MARK)
        || frame.url().includes(SETUP_MARK)
    );
}

const EDGE_MODULE = '/tools/score-studio/studio/workspace/panels/panelsEdge.js';

/**
 * Closes a dock flyout (the Inspector opens one when a card is picked), as the dock itself
 * does.
 */
export async function DismissFlyout(page)
{
    await page.evaluate(async (path) =>
    {
        const edge = await import(path);
        edge.SetEdgeFlyout(null);
    }, EDGE_MODULE);
    await Pause(SETTLE_MS / 4);
}

/** Plays one card from the hand on the first enemy. */
export async function PlayCard(page)
{
    const frame = GameFrame(page);
    await frame.locator(HAND_CARD).nth(CARD_TO_PLAY).click();
    await Pause(SETTLE_MS / 2);
    await frame.locator(ENEMY_BODY).first().click({ force: true });
    await Pause();
    await DismissFlyout(page);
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
            energy: (game.body.innerText.match(/(\d+)\n(\d+)\n(\d+) Draw/) || []).slice(1).join(
                '/',
            ),
        };
    }, {
        frame: FRAME_ID,
        card: HAND_CARD,
    });
}

/** The cards in the hand, in order, as { id, name }; a card shows its name on its first line. */
export function HandCards(page)
{
    return GameFrame(page).evaluate(
        (options) => [...document.querySelectorAll(options.selector)].map((card) => (
            {
                id: card.dataset.cardId,
                name: card.innerText.split(options.lineBreak)[0],
            }
        )),
        {
            selector: HAND_CARD,
            lineBreak: LINE_BREAK,
        },
    );
}

/** Selects a card the way a gallery tile does: search for its name, then press its tile. */
export async function PressGalleryCard(page, card)
{
    await ShowWellTab(page, GALLERY_TAB);
    await page.getByPlaceholder(GALLERY_SEARCH).fill(card.name);
    await Pause();
    await page.locator(`#frame .tile[data-tile-kind="card"][data-key="${card.id}"]`).first()
        .click();
    await Pause(SETTLE_MS / 2);
}

/** The card ids the game outlines now, as instance id to card id. */
export function OutlinedCards(page)
{
    return GameFrame(page).evaluate(() =>
        Object.fromEntries(
            [...document.querySelectorAll('[data-studio-selected]')]
                .map((card) => [card.dataset.instanceId, card.dataset.cardId]),
        )
    );
}

/** Presses the first hand card, as a player would. */
export async function PressHandCard(page, index = 0)
{
    await GameFrame(page).locator(HAND_CARD).nth(index).click();
    await Pause();
}

/** The card Studio has selected now. */
export function SelectedStudioCard(page)
{
    return page.evaluate(async () =>
    {
        const studio = await import('/tools/score-studio/studio/studioState.js');
        return studio.state.selectedCardId;
    });
}

/** What the page has focused: the frame's id while the game keeps the keyboard. */
export function FocusedId(page)
{
    return page.evaluate(() => document.activeElement?.id ?? null);
}

/** The text of each hand card, in order. */
export function HandTexts(page)
{
    return GameFrame(page).evaluate(
        (selector) =>
            [...document.querySelectorAll(selector)]
                .map((card) => card.innerText.replace(/\s+/g, ' ')),
        HAND_CARD,
    );
}

/** The live edit bar's text, or null while it is hidden. */
export function LiveBarText(page)
{
    return page.evaluate(() =>
    {
        const bar = document.querySelector('.live-bar');
        return bar && !bar.hidden
            ? bar.innerText.replace(/\s+/g, ' ')
            : null;
    });
}

/** The effects of a card as Studio holds them now. */
export function StudioCardEffects(page, cardId)
{
    return page.evaluate(async (id) =>
    {
        const studio = await import('/tools/score-studio/studio/studioState.js');
        return JSON.stringify(studio.state.cards.find((card) => card.id === id)?.effects);
    }, cardId);
}

/** The fight's piles and the enemy's HP and statuses, read from the engine in the game frame. */
export function EngineFight(page)
{
    return GameFrame(page).evaluate(async () =>
    {
        const observer = await import('/src/engine/dispatchObserver.js');
        const combat = observer.MountedCombat();
        return {
            hand: combat.piles.hand.length,
            draw: combat.piles.draw.length,
            discard: combat.piles.discard.length,
            enemyHp: combat.enemies[0].hp,
            enemyMaxHp: combat.enemies[0].maxHp,
            enemyStatuses: Object.keys(combat.enemies[0].statuses),
        };
    });
}

/** The entries of the open menu, with ' (grey)' after the ones that cannot run. */
export function OpenMenuEntries(page)
{
    return page.evaluate(() =>
        [...document.querySelectorAll('.menu .mi')].map((node) =>
            node.innerText.replace(/\s+/g, ' ').trim()
            + (node.classList.contains('disabled') || node.getAttribute('aria-disabled') === 'true'
                ? ' (grey)'
                : '')
        )
    );
}

/** Right-clicks the nth object of the selector in the game and waits for Studio's menu. */
export async function RightClickInGame(page, selector, index = 0)
{
    await GameFrame(page).locator(selector).nth(index).click({
        button: 'right',
        force: true,
    });
    await Pause(SETTLE_MS / 2);
}

const REPLAY_POLL_MS = 100;
const REPLAY_TIMEOUT_MS = 60000;
const REPLAY_SETTLE_MS = 800;

/** Waits until Studio is no longer rebuilding the fight by replay, then lets the screen settle. */
export async function WaitForReplayIdle(page)
{
    await Pause(REPLAY_POLL_MS * 3);
    const deadline = Date.now() + REPLAY_TIMEOUT_MS;
    while (Date.now() < deadline)
    {
        const busy = await page.evaluate(async () =>
        {
            const player = await import('/tools/score-studio/studio/playDebug/replayPlayer.js');
            return player.IsReplaying();
        });
        if (!busy)
        {
            await Pause(REPLAY_SETTLE_MS);
            return;
        }
        await Pause(REPLAY_POLL_MS);
    }
    throw new Error('The replay did not finish');
}

/** The commands Studio has recorded for the fight, as their kinds ('debugAction:setHp'). */
export function RecordedKinds(page)
{
    return page.evaluate(async () =>
    {
        const recorder = await import('/tools/score-studio/studio/playDebug/replayRecorder.js');
        const recording = recorder.CurrentRecording();
        return recording.commands.map((command) => (command.action
            ? `${command.type}:${command.action}`
            : command.type)
        );
    });
}

/** Runs a debug action through Studio's own flow, as a menu item does. */
export function RunDebugActionInStudio(page, action, args)
{
    return page.evaluate(async (call) =>
    {
        const flow = await import('/tools/score-studio/studio/playDebug/playActionsFlow.js');
        flow.RunDebugAction(call.action, call.args, true);
    }, {
        action,
        args,
    });
}

/** The hand's instance ids and the second enemy's HP, read from the engine. */
export function EngineSignature(page)
{
    return GameFrame(page).evaluate(async () =>
    {
        const observer = await import('/src/engine/dispatchObserver.js');
        const combat = observer.MountedCombat();
        return JSON.stringify({
            hand: combat.piles.hand.map((card) => card.instanceId),
            enemyHp: combat.enemies.map((enemy) => enemy.hp),
            energy: combat.player.energy,
        });
    });
}

const COMMAND_TIMEOUT_MS = 30000;

/**
 * Waits until Studio has recorded this many commands (the game runs a command once its screen is
 * ready).
 */
export async function WaitForCommands(page, count)
{
    const deadline = Date.now() + COMMAND_TIMEOUT_MS;
    while (Date.now() < deadline)
    {
        if ((await RecordedKinds(page)).length >= count)
        {
            await Pause(REPLAY_POLL_MS * 3);
            return;
        }
        await Pause(REPLAY_POLL_MS);
    }
    throw new Error(`The game did not run ${count} commands`);
}
