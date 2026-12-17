// Real browser test for the unified searchable dropdown in Game Rules.
import assert from 'node:assert/strict';
import { LaunchStudio, Pause } from './helpers/studio-playtest-driver.mjs';
import { Settings } from '../tools/workspace-dev/shared.mjs';
import everywhere from './fixtures/rules-search-browser.json' with { type: 'json' };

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
    await Pause(600);

    // Confirm there is ONE unified combobox input and NO separate <select> in .ce-toolbar.
    assert.equal(await page.locator('.content-editor select').count(), 0, 'no separate section <select>');
    assert.equal(await page.locator('.content-editor input.ce-search').count(), 1, 'one unified search input');

    const input = page.locator('.content-editor input.ce-search');
    const menu = page.locator('.ce-combo-menu');

    // Click into the input -> dropdown opens immediately with all sections.
    await input.click();
    await Pause(200);
    assert.equal(await menu.isVisible(), true, 'dropdown opens on focus/click');
    const allCount = await menu.locator('.ce-combo-item').count();
    assert.ok(allCount >= 15, `expected full section list, got ${allCount}`);

    // Type 'stat' -> dropdown auto-updates live with bold highlighted matches.
    await input.fill('stat');
    await Pause(250);
    const statLabels = await menu.locator('.ce-combo-item-label').allInnerTexts();
    assert.ok(statLabels.some((label) => /Stat formulas/i.test(label)), `Stat formulas shown: ${statLabels}`);
    assert.ok(statLabels.some((label) => /Core stat rules/i.test(label)), `Core stat rules shown: ${statLabels}`);
    assert.ok(await menu.locator('.ce-combo-mark').count() > 0, 'matching letters highlighted');

    if (process.env.SCREENSHOT_PATH)
    {
        await page.screenshot({ path: process.env.SCREENSHOT_PATH });
    }

    // Type 'attr' and press Enter -> jumps straight to Attributes and closes dropdown.
    await input.fill('attr');
    await Pause(200);
    const attrItems = await menu.locator('.ce-combo-item-label').allInnerTexts();
    assert.ok(attrItems[0].includes('Attributes'), `Attributes is top hit, got: ${attrItems[0]}`);
    await input.press('Enter');
    await Pause(400);
    assert.equal(await menu.isVisible(), false, 'dropdown closes after Enter pick');
    assert.equal(await input.inputValue(), 'Attributes', 'input displays picked section label');

    // Switch to Studio settings and type an entry name -> live entry suggestions appear and filter list.
    await input.click();
    await input.fill('Studio settings');
    await Pause(200);
    await input.press('Enter');
    await Pause(500);

    await input.click();
    await input.fill('Timing');
    await Pause(300);
    const entryLabels = await menu.locator('.ce-combo-item-label').allInnerTexts();
    assert.ok(entryLabels.some((label) => label.includes('Timing')), `entry suggestion shown: ${entryLabels}`);
    await menu.locator('.ce-combo-item', { hasText: 'Timing' }).first().click();
    await Pause(300);
    assert.equal(await menu.isVisible(), false, 'dropdown closes after picking entry');

    // Caret button toggles the full section list even after filtering.
    await page.locator('.ce-combo-caret').click();
    await Pause(200);
    assert.equal(await menu.isVisible(), true, 'caret opens full section list');
    assert.ok(await menu.locator('.ce-combo-item').count() >= 15, 'caret shows all sections');

    // A word that lives only in rule text is found from any section and jumps there on pick.
    await input.click();
    await input.fill(everywhere.query);
    await menu.locator(everywhere.groupHeadSelector, { hasText: everywhere.headText }).waitFor();
    const hits = menu.locator(everywhere.metaSelector, { hasText: everywhere.sectionLabel });
    assert.ok(await hits.count() > 0, everywhere.messages.listed);
    await hits.first().click();
    await Pause(everywhere.settleMs);
    assert.equal(await input.inputValue(), everywhere.sectionLabel, everywhere.messages.jumped);

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('; ')}`);
    console.log(`PASS Game Rules searchable dropdown: ${allCount} sections, live filter & keyboard pick verified.`);
}
finally
{
    await browser.close();
    server.stop();
}
