// An SP or MP typed into Studio's card editor is the price Studio shows and the game charges.
// The edits land on a card the cost formula prices (tests/fixtures/studio-cost-pins.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import {
    ChargedCardCosts,
    ChargedCostReader,
    NormalizeStudioCosts,
    PinStudioMana,
    PinStudioStamina,
    StudioLiveCard,
} from '../tools/score-studio/studio/chargedCosts.js';
import { registries, studioCardOverrides } from '../tools/score-studio/studio/studioCore.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-cost-pins.json', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));

function leaveUnedited()
{
}

function editedCard(pin)
{
    const card = structuredClone(registries.cards.get(Case.formulaCardId));
    NormalizeStudioCosts(card);
    pin(card);
    return card;
}

function pinnedManaCard()
{
    return editedCard(card => PinStudioMana(card, Case.pinnedMana));
}

function studioPrice(card)
{
    studioCardOverrides.set(Case.formulaCardId, card);
    try
    {
        return ChargedCardCosts(Case.formulaCardId);
    }
    finally
    {
        studioCardOverrides.delete(Case.formulaCardId);
    }
}

function withCard(card)
{
    return contentBundle.cards.map(shipped =>
        shipped.id === Case.formulaCardId
            ? card
            : shipped
    );
}

// The game built from content whose card JSON holds the Studio edit, as a Save writes it.
function gamePrice(card)
{
    const profile = Profile.resolveGameProfile(Case.studioProfileId);
    const content = Profile.applyGameProfileToContent(
        {
            ...contentBundle,
            cards: withCard(card),
        },
        profile,
    );
    const game = Profile.bindGameProfileRegistries(createRegistries(content), profile);
    return ChargedCostReader(game)(Case.formulaCardId);
}

function projectedCard()
{
    return {
        id: Case.formulaCardId,
        resourceCosts: {
            sp: Case.projectedStamina,
            mp: Case.pinnedMana,
        },
    };
}

test('an MP edit on a formula-priced card is charged in Studio and in the game', () =>
{
    const shipped = registries.cards.get(Case.formulaCardId);
    assert.equal(shipped.staminaCost, undefined, 'the card is priced by the cost formula');
    const unedited = studioPrice(editedCard(leaveUnedited));
    const card = pinnedManaCard();
    const shown = studioPrice(card);
    assert.equal(shown.mana, Case.pinnedMana);
    assert.equal(shown.stamina, unedited.stamina, 'its SP stays the formula price');
    assert.deepEqual(gamePrice(card), shown, 'the game charges what Studio shows');
});

test('an SP edit on a formula-priced card is charged in Studio and in the game', () =>
{
    const card = editedCard(edited => PinStudioStamina(edited, Case.pinnedStamina));
    const shown = studioPrice(card);
    assert.equal(shown.stamina, Case.pinnedStamina);
    assert.deepEqual(gamePrice(card), shown, 'the game charges what Studio shows');
});

test("the live copy keeps a pinned MP and drops the projection's stamped SP", () =>
{
    const pinned = StudioLiveCard(projectedCard(), pinnedManaCard());
    const unpinned = StudioLiveCard(projectedCard(), editedCard(leaveUnedited));
    const pinnedOnly = {
        mp: Case.pinnedMana,
    };
    assert.deepEqual(pinned.resourceCosts, pinnedOnly);
    assert.equal(unpinned.resourceCosts, undefined);
});
