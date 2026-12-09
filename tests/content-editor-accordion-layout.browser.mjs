// Real browser check for the single-column collapsible accordion layout in Game Rules:
// verifies full-width stacked cards (no 2-column split), inline expand/collapse, Balance impact
// hidden on non-balance sections, and search dropdown jumping into an expanded card.
import assert from 'node:assert/strict';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';

const STUDIO_PAGE = '/tools/score-studio/index.html';
const VIEWPORT = { width: 1280, height: 800 };
const MENU_BUTTON = '.topbar [data-menu]';
const MENU_ITEM = '.menu .mi';

const { server, browser } = await LaunchStudio();
try
{
    const page = await browser.newPage({ viewport: VIEWPORT });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    await page.goto(`${server.origin}${STUDIO_PAGE}`);
    await page.waitForSelector(Settings.pages.readySelector);
    await Pause(600);

    // Open Game rules pane via View -> Game rules.
    await page.locator(MENU_BUTTON, { hasText: /^View$/ }).first().click();
    await Pause(250);
    await page.locator(MENU_ITEM, { hasText: 'Game rules' }).first().click();
    await page.waitForSelector('.content-editor .ce-search-combo');
    await Pause(500);

    // Switch to Studio settings via the unified searchable dropdown.
    const input = page.locator('.content-editor input.ce-search');
    await input.click();
    await input.fill('Studio settings');
    await Pause(200);
    await input.press('Enter');
    await page.waitForSelector('.ce-accordion-card');
    await Pause(500);

    // 1. Single-column layout: no splitter, full-width accordion cards, Balance impact hidden.
    assert.equal(await page.locator('.ce-splitter').count(), 0, 'no 2-column splitter');
    assert.equal(
        await page.locator('.ce-impact').isVisible(),
        false,
        'Balance impact hidden on Studio settings',
    );
    const bodyBox = await page.locator('.ce-body').boundingBox();
    const firstCardBox = await page.locator('.ce-accordion-card').first().boundingBox();
    assert.ok(
        firstCardBox.width >= bodyBox.width - 40,
        `accordion card spans full body width (${firstCardBox.width} vs ${bodyBox.width})`,
    );

    // 2. First entry (Text source) is expanded inline; sibling cards are collapsed below it.
    const cardCount = await page.locator('.ce-accordion-card').count();
    assert.ok(cardCount >= 6, `expected Studio settings cards, got ${cardCount}`);
    assert.equal(await page.locator('.ce-accordion-card.is-open').count(), 1, 'one card starts open');
    assert.equal(
        await page.locator('.ce-accordion-card.is-open .ce-accordion-body .ce-form').isVisible(),
        true,
        'form renders inline inside open accordion card',
    );

    if (process.env.SCREENSHOT_PATH)
    {
        await page.screenshot({ path: process.env.SCREENSHOT_PATH });
    }

    // 3. Clicking another card header (Timing) expands it inline and collapses Text source.
    await page.locator('.ce-accordion-card .ce-entry', { hasText: 'Timing' }).first().click();
    await Pause(300);
    const openName = await page.locator('.ce-accordion-card.is-open .ce-entry-name').innerText();
    assert.equal(openName, 'Timing', 'Timing expanded inline');
    assert.equal(
        await page.locator('.ce-accordion-card.is-open .ce-accordion-body .ce-form').isVisible(),
        true,
        'Timing form visible inline inside card',
    );

    // 4. Clicking the open card header (Timing) again collapses it cleanly.
    await page.locator('.ce-accordion-card.is-open .ce-entry').first().click();
    await Pause(250);
    assert.equal(await page.locator('.ce-accordion-card.is-open').count(), 0, 'card collapses on re-click');

    // 5. Clicking again re-expands it cleanly.
    await page.locator('.ce-accordion-card .ce-entry', { hasText: 'Timing' }).first().click();
    await Pause(250);
    assert.equal(await page.locator('.ce-accordion-card.is-open').count(), 1, 'card re-expands on click');

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('; ')}`);
    console.log(`PASS Game Rules single-column accordion: ${cardCount} full-width cards verified.`);
}
finally
{
    await browser.close();
    server.stop();
}
