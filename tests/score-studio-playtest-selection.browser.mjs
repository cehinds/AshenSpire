// Usage: node tests/score-studio-playtest-selection.browser.mjs
// Real browser check of selection sync in Score Studio: a press on a card in the fight selects its
// record and lights its Watch row without taking focus from the game; a card selected in the
// gallery is outlined on every copy in the fight; Link selection off stops both.
import assert from 'node:assert/strict';
import {
    DismissFlyout,
    FocusedId,
    HandCards,
    LaunchStudio,
    OpenPlaytest,
    OutlinedCards,
    Pause,
    PressGalleryCard,
    PressHandCard,
    SelectedStudioCard,
    ShowWellTab,
} from './helpers/studio-playtest-driver.mjs';

const PLAYTEST_TAB = 'Playtest';
const FRAME_ID = 'play-game-frame';
const LOCATED_ROW = '.dbg-located';
const LINK_BUTTON = '[aria-label="Link selection"]';
const PASS_MESSAGE = 'PASS selection is two-way, keeps the game focused and can be unlinked.';

function locatedRowIsShown(page)
{
    return page.evaluate((selector) =>
    {
        const row = document.querySelector(selector);
        const pane = row?.closest('.dbg-pane');
        if (!row || !pane)
        {
            return false;
        }
        const rowBox = row.getBoundingClientRect();
        const paneBox = pane.getBoundingClientRect();
        return rowBox.top >= paneBox.top && rowBox.bottom <= paneBox.bottom;
    }, LOCATED_ROW);
}

async function assertPressSelects(page, hand)
{
    await PressHandCard(page, 0);
    assert.equal(await SelectedStudioCard(page), hand[0].id, 'the pressed card is selected');
    assert.equal(await FocusedId(page), FRAME_ID, 'the game keeps focus');
    assert.ok(await locatedRowIsShown(page), 'the Watch row of the card is lit and in view');
    const outlined = Object.values(await OutlinedCards(page));
    assert.ok(outlined.length > 0 && outlined.every((id) => id === hand[0].id));
}

async function assertGallerySelectionOutlines(page, other)
{
    await PressGalleryCard(page, other);
    assert.equal(await SelectedStudioCard(page), other.id, 'the gallery selected the card');
    await ShowWellTab(page, PLAYTEST_TAB);
    const outlined = await OutlinedCards(page);
    const copies = (await HandCards(page)).filter((card) => card.id === other.id).length;
    assert.equal(Object.keys(outlined).length, copies, 'every copy is outlined');
    assert.ok(Object.values(outlined).every((id) => id === other.id));
}

async function assertUnlinkedDoesNothing(page, selectedId)
{
    await DismissFlyout(page);
    await page.locator(LINK_BUTTON).first().click();
    await Pause();
    assert.deepEqual(await OutlinedCards(page), {}, 'unlinking clears the outlines');
    await PressHandCard(page, 0);
    assert.equal(await SelectedStudioCard(page), selectedId, 'a press selects nothing');
}

async function run()
{
    const { server, browser } = await LaunchStudio();
    try
    {
        const { page, errors } = await OpenPlaytest(browser, server);
        const hand = await HandCards(page);
        const other = hand.find((card) => card.id !== hand[0].id);
        assert.ok(other, 'the hand has two different cards');
        await assertPressSelects(page, hand);
        await assertGallerySelectionOutlines(page, other);
        await assertUnlinkedDoesNothing(page, other.id);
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
