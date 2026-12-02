// Verifies per-card appearances collection and immutable starterDeck/cardPools updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    CollectCardAppearances,
    RemoveCardPoolCard,
    SetCardPoolCard,
    SetStarterDeckCopies,
} from '../tools/score-studio/studio/cardAppearancesModel.js';

const fixture = JSON.parse(
    readFileSync(fileURLToPath(new URL('./fixtures/card-appearances.json', import.meta.url)), 'utf8'),
);

test('CollectCardAppearances gathers custom decks, starter decks, and card pools', () =>
{
    const result = CollectCardAppearances(fixture.cardId, {
        customDecks: fixture.customDecks,
        starterDeck: fixture.starterDeck,
        cardPools: fixture.cardPools,
    });

    assert.equal(result.decks.length, 1);
    assert.equal(result.decks[0].copies, 2);
    assert.equal(result.starterDecks.length, 3);
    assert.equal(result.starterDecks[0].copies, 3);
    assert.equal(result.starterDecks[1].copies, 2);
    assert.equal(result.starterDecks[1].isSpecial, true);
    assert.equal(result.starterDecks[2].copies, 0);
    assert.equal(result.cardPools.length, 2);
    assert.equal(result.availablePools.length, 3);
});

test('SetStarterDeckCopies updates, appends, and removes entries without mutating input', () =>
{
    const updated = SetStarterDeckCopies(
        fixture.starterDeck,
        fixture.targets.rogue,
        fixture.cardId,
        2,
    );
    assert.equal(
        updated.classDecks[fixture.targets.rogue].find(entry => entry.card === fixture.cardId)?.copies,
        2,
    );
    assert.equal(
        fixture.starterDeck.classDecks[fixture.targets.rogue].some(
            entry => entry.card === fixture.cardId,
        ),
        false,
    );

    const removed = SetStarterDeckCopies(
        updated,
        fixture.targets.shared,
        fixture.cardId,
        0,
    );
    assert.equal(removed.shared.some(entry => entry.card === fixture.cardId), false);
});

test('SetCardPoolCard and RemoveCardPoolCard update pool mappings immutably', () =>
{
    const assigned = SetCardPoolCard(
        fixture.cardPools,
        fixture.targets.defendPool,
        fixture.cardId,
    );
    assert.equal(
        assigned[fixture.targets.defendPool].byTag[fixture.targets.defaultTag],
        fixture.cardId,
    );
    assert.equal(
        fixture.cardPools[fixture.targets.defendPool].byTag[fixture.targets.defaultTag],
        fixture.otherCardId,
    );

    const trimmedTag = RemoveCardPoolCard(
        assigned,
        fixture.targets.strikePool,
        fixture.targets.byTag,
        fixture.targets.defaultTag,
    );
    assert.equal(
        trimmedTag[fixture.targets.strikePool].byTag[fixture.targets.defaultTag],
        undefined,
    );

    const trimmedClass = RemoveCardPoolCard(
        trimmedTag,
        fixture.targets.specialPool,
        fixture.targets.byClass,
        fixture.targets.reaverClassKey,
        fixture.targets.defaultTag,
    );
    assert.equal(
        trimmedClass[fixture.targets.specialPool].byClass[fixture.targets.reaverClassKey][
            fixture.targets.defaultTag
        ],
        undefined,
    );
});
