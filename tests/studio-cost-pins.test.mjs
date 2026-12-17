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
    UnpinStudioCosts,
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
    studioCardOverrides.set(card.id, card);
    try
    {
        return ChargedCardCosts(card.id);
    }
    finally
    {
        studioCardOverrides.delete(card.id);
    }
}

function authoredCard(cardId = Case.formulaCardId)
{
    return contentBundle.cards.find(card => card.id === cardId);
}

// The edit starts from the card as its content JSON authors it.
function editedCard(pin, cardId = Case.formulaCardId)
{
    const card = structuredClone(authoredCard(cardId));
    NormalizeStudioCosts(card);
    // The engine caches a resolved card by identity, so the shown price is read from a copy.
    pin(card, studioPrice(structuredClone(card)));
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
        shipped.id === card.id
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
function gamePrice(content, cardId)
{
    const profile = Profile.resolveGameProfile(Case.studioProfileId);
    const projected = Profile.applyGameProfileToContent(content, profile);
    const game = Profile.bindGameProfileRegistries(createRegistries(projected), profile);
    return ChargedCostReader(game)(cardId);
}

function assertSavedPrice(card, expected)
{
    const content = contentWith(savedCard(card));
    const validation = validateContent(content);
    assert.deepEqual(validation.errors, [], 'the saved card passes content validation');
    const shown = studioPrice(card);
    assert.equal(shown.stamina, expected.stamina);
    assert.equal(shown.mana, expected.mana);
    assert.deepEqual(gamePrice(content, card.id), shown, 'the game charges what Studio shows');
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

test('an SP edit on a graded card keeps the MP it showed, not its grade row MP', () =>
{
    const unedited = studioPrice(editedCard(leaveUnedited, Case.gradedCardId));
    const card = editedCard(
        (edited, shown) => PinStudioStamina(edited, Case.pinnedStamina, shown),
        Case.gradedCardId,
    );
    assertSavedPrice(card, {
        stamina: Case.pinnedStamina,
        mana: unedited.mana,
    });
});

test('an MP 0 edit on a fixed spell is charged 0, not the spell Mana minimum', () =>
{
    const unedited = studioPrice(editedCard(leaveUnedited, Case.fixedSpellCardId));
    const card = editedCard(
        (edited, shown) => PinStudioMana(edited, Case.zeroMana, shown),
        Case.fixedSpellCardId,
    );
    assertSavedPrice(card, {
        stamina: unedited.stamina,
        mana: Case.zeroMana,
    });
});

test("un-pinning a card puts back the shipped card's cost fields", () =>
{
    const shipped = editedCard(leaveUnedited);
    const card = editedCard((edited, shown) => PinStudioStamina(edited, Case.pinnedStamina, shown));
    UnpinStudioCosts(card, shipped);
    assert.deepEqual(card, shipped);
});
