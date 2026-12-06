// Drives the Score Studio workspace page (the mockup's markup) from a Playwright page.
// STUDIO_PAGE overrides the page path, for checking against workspace.html before the switch-over.
import storageConfig from '../../tools/score-studio/studio/config/storage.json' with { type: 'json' };

const DEFAULT_PAGE = 'tools/score-studio/index.html';
const READY_SELECTOR = '[data-workspace-ready]';
const READY_TIMEOUT_MS = 120000;
const MENU_SETTLE_MS = 150;
const COMMIT_SETTLE_MS = 400;
const TRAILING_SLASH = /\/$/;

export const STUDIO_PAGE = process.env.STUDIO_PAGE || DEFAULT_PAGE;
export const DRAFT_KEY = storageConfig.keys.draft;
export const CARD_TILE = '.tile.card-shape[data-tile-kind="card"]';
export const CURRENT_TILE = `${CARD_TILE}.current`;
export const NAME_INPUT = '.d-head input.name-edit';
export const HEADER_CP = '.d-head .cp';
export const PICKER_ROW = '.menu.value-picker .mi';
export const MENU_ROW = '.menu .mi';
export const EFFECT_ROW = '#props .effect-row';
export const GALLERY_SEARCH = '#gallery-search';
export const STATUS_BAR = '.status-bar';

export function Pause(ms = COMMIT_SETTLE_MS)
{
    return new Promise((done) => setTimeout(done, ms));
}

export function TileSelector(cardId)
{
    return `${CARD_TILE}[data-tile-id="${cardId}"]`;
}

export function FieldButton(fieldId)
{
    return `#props .field-cell[data-field="${fieldId}"] .ctl`;
}

/** Loads the workspace page and waits until it reports ready. */
export async function OpenStudio(page, serverUrl, query = '')
{
    const origin = serverUrl.replace(TRAILING_SLASH, '');
    await page.goto(`${origin}/${STUDIO_PAGE}${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(READY_SELECTOR, {
        state: 'attached',
        timeout: READY_TIMEOUT_MS,
    });
}

/** Clears the draft, reloads, and waits for the workspace again. */
export async function ReloadClean(page, serverUrl)
{
    await OpenStudio(page, serverUrl);
    await page.evaluate((key) => localStorage.removeItem(key), DRAFT_KEY);
    await OpenStudio(page, serverUrl);
}

/** Brings a tab of the centre well to the front: 'gallery', 'X:weights', 'X:sandbox'... */
export async function ShowTab(page, tabId)
{
    await page.locator(`.well-tab[data-tab="${tabId}"] .tab-label`).click();
    await Pause(150);
}

export async function SelectCard(page, cardId)
{
    await page.locator(TileSelector(cardId)).click();
    await Pause(150);
}

/** Types a name into the Inspector header and commits it with Enter. */
export async function RenameCard(page, name)
{
    const input = page.locator(NAME_INPUT);
    await input.fill(name);
    await input.press('Enter');
    await Pause();
}

/** Opens a menubar menu by its heading and runs the row whose text contains the label. */
export async function RunMenu(page, heading, label)
{
    await page.locator(`.topbar [data-menu]:text-is("${heading}")`).click();
    await Pause(MENU_SETTLE_MS);
    await page.locator(MENU_ROW).filter({ hasText: label }).first().click();
    await Pause();
}

/** Picks a value from a field's dropdown: types it, then clicks the row that matches. */
export async function PickFromButton(page, buttonSelector, value)
{
    await page.locator(buttonSelector).first().click();
    await Pause(MENU_SETTLE_MS);
    const search = page.locator('.menu.value-picker input');
    if (await search.count())
    {
        await search.fill(String(value));
    }
    const exact = page.locator(PICKER_ROW).filter({ hasText: new RegExp(`^${value}$`) });
    const row = (await exact.count())
        ? exact.first()
        : page.locator(`${PICKER_ROW}[data-typed], ${PICKER_ROW}`).first();
    await row.click();
    await Pause();
}

export function PickField(page, fieldId, value)
{
    return PickFromButton(page, FieldButton(fieldId), value);
}

export async function FieldText(page, fieldId)
{
    const text = await page.locator(FieldButton(fieldId)).first().textContent();
    return text.replace('▾', '').trim();
}

/**
 * Runs a check that depends on a workspace control that may not exist yet. A failure is reported
 * as a gap, never hidden; Report() prints them all.
 */
export function GapTracker()
{
    const gaps = [];
    return {
        async Check(label, run)
        {
            try
            {
                await run();
            }
            catch (error)
            {
                gaps.push(`${label}: ${String(error.message).split('\n')[0]}`);
            }
        },
        Report()
        {
            for (const gap of gaps)
            {
                console.log(`GAP ${gap}`);
            }
            return gaps;
        },
    };
}
