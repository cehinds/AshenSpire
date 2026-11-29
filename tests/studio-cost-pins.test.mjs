// An SP or MP typed into Studio's card editor is the price Studio shows and the game charges.
// The edits land on a card the cost formula prices (tests/fixtures/studio-cost-pins.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { validateContent } from '../src/model/validate.js';
import * as Profile from '../src/model/gameProfile.js';
import {
    ChargedCardCosts,
    ChargedCostReader,
    NormalizeStudioCosts,
    PinStudioMana,
    PinStudioStamina,
    StudioLiveCard,
} from '../tools/score-studio/studio/chargedCosts.js';
import { studioCardOverrides } from '../tools/score-studio/studio/studioCore.js';
import {
    StudioSaveData,
    StudioSaveDocument,
    StudioSaveFileNames,
} from '../tools/score-studio/studioSaveFiles.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-cost-pins.json', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));

function leaveUnedited()
{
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

function authoredCard()
{
    return contentBundle.cards.find(card => card.id === Case.formulaCardId);
}

// The edit starts from the card as its content JSON authors it.
function editedCard(pin)
{
    const card = structuredClone(authoredCard());
    NormalizeStudioCosts(card);
    pin(card, studioPrice(card));
    return card;
}

// The card as a Studio Save writes it and the game reads it back.
function savedCard(card)
{
    const document = StudioSaveDocument(
        StudioSaveFileNames.Cards,
        {
            cards: [card],
            removedCardIds: [],
        },
        Case.savedAt,
    );
    const reloaded = JSON.parse(JSON.stringify(document));
    return StudioSaveData(StudioSaveFileNames.Cards, reloaded).cards[0];
}

function withCard(card)
{
    return contentBundle.cards.map(shipped =>
        shipped.id === Case.formulaCardId
            ? card
            : shipped
    );
}

function contentWith(card)
{
    return {
        ...contentBundle,
        cards: withCard(card),
    };
}

// The game built from content whose card JSON holds the saved Studio edit.
function gamePrice(content)
{
    const profile = Profile.resolveGameProfile(Case.studioProfileId);
    const projected = Profile.applyGameProfileToContent(content, profile);
    const game = Profile.bindGameProfileRegistries(createRegistries(projected), profile);
    return ChargedCostReader(game)(Case.formulaCardId);
}

function assertSavedPrice(card, expected)
{
    const content = contentWith(savedCard(card));
    const validation = validateContent(content);
    assert.deepEqual(validation.errors, [], 'the saved card passes content validation');
    const shown = studioPrice(card);
    assert.equal(shown.stamina, expected.stamina);
    assert.equal(shown.mana, expected.mana);
    assert.deepEqual(gamePrice(content), shown, 'the game charges what Studio shows');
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

test('a saved MP edit on a formula-priced card validates and is charged as typed', () =>
{
    const shipped = authoredCard();
    assert.equal(shipped.staminaCost, undefined, 'the card is priced by the cost formula');
    const unedited = studioPrice(editedCard(leaveUnedited));
    const card = editedCard((edited, shown) => PinStudioMana(edited, Case.pinnedMana, shown));
    assertSavedPrice(card, {
        stamina: unedited.stamina,
        mana: Case.pinnedMana,
    });
});

test('a saved SP edit on a formula-priced card validates and is charged as typed', () =>
{
    const unedited = studioPrice(editedCard(leaveUnedited));
    const card = editedCard((edited, shown) => PinStudioStamina(edited, Case.pinnedStamina, shown));
    assertSavedPrice(card, {
        stamina: Case.pinnedStamina,
        mana: unedited.mana,
    });
});

test("the live copy of a formula-priced card drops the projection's stamped costs", () =>
{
    const live = StudioLiveCard(projectedCard(), editedCard(leaveUnedited));
    assert.equal(live.resourceCosts, undefined);
});
